"""Offline contract rehearsals. Nothing is sent to providers or persisted."""

from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from collections import Counter
from heapq import heappop, heappush
from unittest.mock import Mock
from unittest import TestCase, main


@dataclass
class Rehearsal:
    adapters: dict = field(default_factory=dict)
    sent: set = field(default_factory=set)

    def deliver(self, event, user, channels):
        for channel in channels:
            key = (event, user, channel)
            if key in self.sent:
                continue
            if self.adapters[channel].send(user, event) == 202:
                self.sent.add(key)


def validate_video(file):
    return (
        file["owner"] == file["actor"]
        and file["permission"]
        and file["adult"]
        and file["duration"] <= 30
        and file["bytes"] <= 20_000_000
        and file["format"] == "video/mp4"
        and file["reviewed"]
    )


def authorize(provider, token, verify, nonce, now):
    claims = verify(provider, token)
    if (
        claims["issuer"] != provider
        or claims["aud"] != "pairing"
        or claims["nonce"] != nonce
        or claims["expires"] <= now
    ):
        return None
    return (provider, claims["sub"])


class Contracts(TestCase):
    def test_mock_provider_callbacks(self):
        now = datetime.now(timezone.utc)
        for name in ["LINE", "Google"]:
            claims = dict(
                issuer=name,
                sub="100",
                aud="pairing",
                nonce="one",
                expires=now + timedelta(minutes=1),
            )
            sdk = Mock(return_value=claims)
            self.assertEqual(authorize(name, "mock", sdk, "one", now), (name, "100"))
            self.assertIsNone(authorize(name, "mock", sdk, "wrong", now))
            self.assertIsNone(
                authorize(name, "mock", sdk, "one", now + timedelta(minutes=1))
            )

    def test_mock_sms_email_line_delivery_retry(self):
        h = Rehearsal()
        for channel in ["SMS", "Email", "LINE"]:
            h.adapters[channel] = Mock()
            h.adapters[channel].send.side_effect = [503, 202]
        for _ in range(3):
            h.deliver("booking approved", "sandbox", h.adapters)
        self.assertEqual(len(h.sent), 3)
        for adapter in h.adapters.values():
            self.assertEqual(adapter.send.call_count, 2)

    def test_mock_review_queue(self):
        good = dict(
            owner="Mia",
            actor="Mia",
            adult=True,
            permission=True,
            reviewed=True,
            duration=27,
            bytes=15000000,
            format="video/mp4",
        )
        self.assertTrue(validate_video(good))
        for update in [
            dict(permission=False),
            dict(duration=31),
            dict(actor="other"),
            dict(reviewed=False),
            dict(adult=False),
            dict(bytes=21000000),
        ]:
            self.assertFalse(validate_video({**good, **update}))

    def test_priority_and_private_events(self):
        queue = []
        for j, tier in enumerate(["Member", "Gold", "Black", "Gold"]):
            heappush(queue, (["Black", "Gold", "Member"].index(tier), j, tier))
        self.assertEqual([heappop(queue)[1] for i in range(4)], [2, 1, 3, 0])
        roster = {"host", "concierge", "invited"}
        self.assertFalse("visitor" in roster)

    def test_mock_booking_calendar(self):
        # One confirmed 08:00 Taiwan tee time + 20 minute check-in.
        tw = timezone(timedelta(hours=8))
        tee = datetime(2030, 4, 15, 8, 0, tzinfo=tw)
        checkin = tee - timedelta(minutes=20)
        self.assertEqual(
            checkin.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ"),
            "20300414T234000Z",
        )
        self.assertEqual((tee + timedelta(days=1)).hour, 8)


if __name__ == "__main__":
    main()
