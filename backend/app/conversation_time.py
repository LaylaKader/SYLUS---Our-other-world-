from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


DEFAULT_TIMEZONE = "Asia/Dhaka"
N109_TIME_OFFSET = timedelta(hours=2)


def n109_clock(owner_local: datetime) -> datetime:
    # Keep the displayed N109 UTC offset consistent with its two-hour lead.
    owner_offset = owner_local.utcoffset() or timedelta(0)
    n109_wall_time = owner_local.replace(tzinfo=None) + N109_TIME_OFFSET
    return n109_wall_time.replace(tzinfo=timezone(owner_offset + N109_TIME_OFFSET))


def n109_daily_rhythm(hour: int) -> str:
    if 5 <= hour < 9:
        return "morning briefings, reviewing overnight developments, and the day's first decisions"
    if 9 <= hour < 13:
        return "Onychinus operations, negotiations, Protocore logistics, and intelligence work"
    if 13 <= hour < 16:
        return "a meal break, checking in with his people, or a quieter stretch between obligations"
    if 16 <= hour < 20:
        return "meetings, security decisions, planning, and overseeing the organisation"
    if 20 <= hour < 24:
        return "private work, records, reading, music, or winding down after business"
    return "late-night work, a rare quiet hour, or sleep when his responsibilities allow"


def elapsed_phrase(seconds: int) -> str:
    seconds = max(0, int(seconds))
    if seconds < 60:
        return f"{seconds} seconds"
    minutes = seconds // 60
    if minutes < 60:
        return f"about {minutes} minute" + ("" if minutes == 1 else "s")
    hours, remaining = divmod(minutes, 60)
    if hours < 24:
        return f"about {hours} hour" + ("" if hours == 1 else "s") + (f" and {remaining} minutes" if remaining else "")
    days, remaining_hours = divmod(hours, 24)
    return f"about {days} day" + ("" if days == 1 else "s") + (f" and {remaining_hours} hours" if remaining_hours else "")



def owner_zone(name: str | None = None) -> ZoneInfo:
    try:
        return ZoneInfo(name or DEFAULT_TIMEZONE)
    except (ZoneInfoNotFoundError, ValueError):
        return ZoneInfo(DEFAULT_TIMEZONE)


def conversation_clock(now: datetime, zone: ZoneInfo, previous: datetime | None = None) -> str:
    local = now.astimezone(zone)
    n109 = n109_clock(local)
    note = (
        f"Current owner-local time: {local:%A, %Y-%m-%d %H:%M:%S} ({zone.key}). "
        f"Simulated N109 clock: {n109:%A, %Y-%m-%d %H:%M:%S} (two hours ahead, private fictional continuity). "
        f"Possible N109 rhythm: {n109_daily_rhythm(n109.hour)}. This is a routine, not a confirmed activity. "
        "Use each clock's own date for tonight, tomorrow, and plans. If discussing a time she gave, "
        "interpret it in her local time unless she specifies otherwise. Only mention a clock when it matters."
    )
    if previous is not None:
        note += f" Time since Umi's last contact: {elapsed_phrase((now - previous).total_seconds())}."
    return note
