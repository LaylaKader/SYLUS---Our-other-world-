from datetime import datetime, timezone

from app.conversation_time import conversation_clock, n109_clock, owner_zone


def test_clocks_cross_midnight_independently():
    now = datetime(2026, 11, 28, 17, 15, tzinfo=timezone.utc)
    previous = datetime(2026, 11, 28, 16, 45, tzinfo=timezone.utc)

    context = conversation_clock(now, owner_zone("Asia/Dhaka"), previous)

    assert "Saturday, 2026-11-28 23:15:00" in context
    assert "Sunday, 2026-11-29 01:15:00" in context
    assert "Time since Umi's last contact: about 30 minutes" in context


def test_n109_keeps_its_wall_time_offset_across_dst():
    now = datetime(2026, 3, 29, 0, 30, tzinfo=timezone.utc)
    local = now.astimezone(owner_zone("Europe/London"))

    assert local.hour == 0
    assert n109_clock(local).hour == 2
