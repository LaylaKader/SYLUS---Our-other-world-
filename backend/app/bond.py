"""Event-led, persistent relationship progression for the private Sylus companion."""
from __future__ import annotations

import re
import hashlib
from collections import defaultdict
from math import log1p
from datetime import datetime, timedelta, timezone
from .conversation_time import owner_zone
from .db import connection


STAGES = [
    (1, 0, "A First Encounter", "A beginning. Neither of you knows yet what this connection may become."),
    (2, 20, "Familiar Faces", "The first patterns are taking shape; familiar words and habits are beginning to matter."),
    (3, 55, "A Private Rhythm", "You are finding a rhythm that belongs to the two of you."),
    (4, 100, "Trusted Company", "Comfort is growing. Silence and conversation both feel more natural."),
    (5, 160, "The First Confidences", "Small truths are being entrusted, remembered, and treated with care."),
    (6, 240, "Closer Than Before", "Shared history is beginning to influence how openly you meet each other."),
    (7, 340, "A Chosen Constant", "Consistency matters now. This connection has become part of the shape of your days."),
    (8, 460, "Under the Guard", "More vulnerability is met with understanding; the guarded parts are not always hidden."),
    (9, 600, "深い絆 · Deepening Bond", "Affection, trust, and shared history are reinforcing one another."),
    (10, 760, "An Intimate Alliance", "You know how to challenge, reassure, and stand beside one another."),
    (11, 950, "Beyond the Distance", "The bond has its own language, continuity, and a depth built over time."),
    (12, 1160, "An Unbreakable Promise", "A rare, deeply established connection shaped by everything you have chosen to share."),
]

def _clamp(value: float) -> int:
    return max(0, min(100, int(round(value))))

def _emotion_shaped_gains(
    gains: dict[str, int], points: int, event_key: str, emotion: dict | None
) -> tuple[dict[str, int], int]:
    """Let Sylus's recorded emotional response subtly shape the relationship reward."""
    state = emotion if isinstance(emotion, dict) else {}
    def value(name: str) -> float:
        try:
            return max(0.0, min(1.0, float(state.get(name, 0.0))))
        except (TypeError, ValueError):
            return 0.0

    warmth = value("warmth")
    affection = value("affection")
    tenderness = value("tenderness")
    amusement = value("amusement")
    curiosity = value("curiosity")
    pride = value("pride")
    concern = value("concern")
    protectiveness = value("protectiveness")
    respect = value("respect")
    factor = max(0.8, min(1.3,
        0.82 + warmth * 0.12 + affection * 0.10 + tenderness * 0.10
        + respect * 0.08 + curiosity * 0.06 + amusement * 0.05 + pride * 0.05
    ))
    adjusted = dict(gains)
    if event_key in {"affection", "shared_memory"}:
        adjusted["affection"] = adjusted.get("affection", 0) + round(tenderness * 2)
    if event_key in {"trust", "comfort", "vulnerability", "repair"}:
        adjusted["emotional_safety"] = adjusted.get("emotional_safety", 0) + round(
            (warmth + tenderness + concern + protectiveness) / 2
        )
        adjusted["trust"] = adjusted.get("trust", 0) + round(respect * 1.5)
    if event_key == "personal_curiosity":
        adjusted["familiarity"] = adjusted.get("familiarity", 0) + round(curiosity * 2)
        adjusted["shared_experiences"] = adjusted.get("shared_experiences", 0) + round(warmth)
    if event_key == "achievement":
        adjusted["affection"] = adjusted.get("affection", 0) + round(pride * 2)
    if event_key in {"gratitude", "comfort"}:
        adjusted["affection"] = adjusted.get("affection", 0) + round(warmth)
    return adjusted, max(1, int(round(points * factor)))



def _signals(text: str) -> list[tuple[str, str, str, dict[str, int], int]]:
    """Return grounded, user-authored signals; distinct meaningful signals can coexist in one turn."""
    value = re.sub(r"\s+", " ", text.casefold().replace("’", "'")).strip()
    found = []
    rules = [
        ("personal_curiosity", "Curiosity about each other", "Umi showed genuine interest in Sylus's abilities, history, or life beyond their conversations.", r"\b(?:tell me|teach me|i want to know|i'd like to know|i wanna know|can i ask|do you mind if i ask|i'm curious about|im curious about)\b.{0,90}\b(?:your evol|your abilities|your power|your past|your childhood|your life|your work|your world|n109|mephisto|your interests)\b|\b(?:your evol|your abilities|your power|your past|your childhood|your life|your work|your world)\b.{0,90}\b(?:tell me|explain|know more|ask you)\b", {"familiarity": 3, "shared_experiences": 2, "affection": 1}, 5),
        ("affection", "Affection shared", "An affectionate moment was openly shared.", r"\bi love you\b|\bi adore you\b|\bi miss you\b|\bi wish we (?:could|were) together\b|\bi (?:really )?like spending time with you\b|\bi miss talking to you\b|\bi was thinking about you\b|\bi look forward to (?:talking|our conversations)\b|\bi like having you around\b|\bi wish you were here\b|\byou make me smile\b|\bi(?:\x27m| am) glad (?:we talked|you called|you\x27re here)\b", {"affection": 7, "commitment": 2, "comfort": 1}, 9),
        ("trust", "Trust offered", "A moment of explicit trust or personal confidence was shared.", r"\bi trust you\b|\bi feel safe with you\b|\bi can tell you anything\b|\bi want to tell you something personal\b|\bi can be honest with you\b|\bi don't feel judged by you\b|\bi know i can rely on you\b|\bi came to you because\b|\bi feel okay telling you\b|\bi don't have to hide (?:this|anything|myself)\b", {"trust": 8, "emotional_safety": 6, "vulnerability": 3, "comfort": 2}, 10),
        ("comfort", "Ease and comfort", "Umi expressed that she can relax, be herself, or speak freely with Sylus.", r"\bi feel (?:comfortable|at ease|at home|relaxed|understood) (?:with you|around you|talking to you)\b|\bi feel understood\b|\bi can be myself (?:with you|around you)\b|\bi don't have to pretend\b|\bi can talk to you (?:about anything|freely)\b|\bit's easy to talk to you\b|\bi can relax around you\b|\byou make me feel at ease\b|\bi don't feel judged\b|\bi feel calmer after talking to you\b|\bi feel like i can just be me\b", {"emotional_safety": 7, "trust": 3, "comfort": 8}, 8),
        ("vulnerability", "A guarded truth", "Umi shared a difficult feeling or personal vulnerability.", r"\bi feel (?:scared|afraid|lonely|overwhelmed|hopeless|insecure|ashamed|embarrassed|vulnerable|anxious|worried)\b|\bi(?:'m| am) (?:struggling|not okay|having a hard time|not used to opening up)\b|\bi have never told anyone\b|\bi(?:'ve| have) never (?:said|shared|admitted) this (?:before|to anyone)\b|\bi don't usually talk about this\b|\bthis is hard to admit\b|\bi'm afraid to tell you\b|\bi've been keeping this to myself\b|\bi usually keep this to myself\b|\bi haven't told anyone (?:else|about this)\b|\bi'm embarrassed to admit\b|\bi don't know how to say this\b|\bi need you to listen\b|\bi'm not used to sharing this\b|\bi'm scared you'll think\b", {"vulnerability": 8, "emotional_safety": 4, "trust": 3, "comfort": 1}, 9),
        ("repair", "A moment of repair", "A disagreement or hurt was approached with honesty and care.", r"\bi(?:'m| am) sorry\b|\bi didn't mean to hurt\b|\blet's talk this through\b|\bi forgive you\b|\bcan we work this out\b", {"trust": 3, "emotional_safety": 5, "commitment": 3}, 8),
        ("personal_detail", "A detail from everyday life", "Umi shared a specific preference, routine, interest, or piece of personal background.", r"\bmy (?:favorite|favourite|usual|daily|morning|evening|routine|hobby|interest|plan)\b|\bi (?:usually|often|rarely|prefer|enjoy|love|hate|study|work|live|grew up|am interested in|am into)\b|\bwhen i was (?:younger|a child|little)\b|\bi'm (?:a student|studying|working|learning)\b", {"familiarity": 2, "shared_experiences": 1, "comfort": 1, "sylus_comfort": 1}, 3),
        ("shared_memory", "A memory revisited", "A specific shared moment or story was brought back into the present.", r"\bremember when we\b|\bour first (?:time|date|call|trip|game|conversation)\b|\bthat time we\b|\bwe did that together\b|\bthe time you and i\b", {"familiarity": 1, "shared_experiences": 4}, 5),
        ("achievement", "A win worth sharing", "A personal achievement or difficult step was shared with Sylus.", r"\bi (?:passed|got accepted|got the offer|finished|submitted|won|succeeded)\b|\bi did it\b|\bi finally (?:managed|completed)\b", {"shared_experiences": 2, "commitment": 2, "affection": 1}, 5),
        ("gratitude", "Care acknowledged", "Umi acknowledged a moment of care or understanding.", r"\bthank you for listening\b|\bthat helped me\b|\bi appreciate you\b|\bi'm glad i told you\b|\bi feel better now\b", {"emotional_safety": 3, "trust": 1, "affection": 1, "comfort": 2}, 4),
        ("trust_breach", "Trust needs repair", "A clear statement of broken trust or a broken promise was expressed.", r"\bi can't trust you\b|\byou lied to me\b|\byou broke your promise\b|\byou ignored my boundary\b|\bi don't feel safe with you\b", {"trust": -10, "emotional_safety": -9, "commitment": -3}, -6),
        ("commitment", "Choosing to return", "A clear intention to keep building the connection was expressed.", r"\bi want us to\b|\bi want to keep (?:this|building)\b|\bi choose you\b|\bi'm not going anywhere\b|\blet's keep (?:this|going)\b", {"commitment": 8, "trust": 2, "affection": 2}, 10),
    ]
    for key, title, description, pattern, gains, points in rules:
        if re.search(pattern, value, re.I):
            found.append((key, title, description, gains, points))
    # Avoid rewarding a single message for many overlapping keywords.
    priority = {"trust_breach": 0, "trust": 1, "comfort": 2, "vulnerability": 3, "repair": 4, "commitment": 5, "affection": 6, "gratitude": 7, "achievement": 8, "personal_curiosity": 9, "personal_detail": 10, "shared_memory": 11}
    return sorted(found, key=lambda item: priority.get(item[0], 99))


def _sylus_signals(text: str) -> list[tuple[str, str, str, dict[str, int], int]]:
    """Detect reciprocal affection, trust, comfort and initiative in Sylus's actual replies.

    Signals are intentionally varied: direct affection is not the only evidence.
    Concern, invitations to stay, attentive listening, personal disclosure, playful
    familiarity and curiosity all count, with smaller weights where appropriate.
    """
    value = re.sub(r"\s+", " ", str(text or "").casefold().replace("’", "'")).strip()
    rules = [
        ("sylus_affection", "Sylus showed affection", "Sylus expressed fondness, longing, or that Umi's presence matters to him.",
         r"\b(?:i missed you|i've missed you|i was thinking about you|i thought about you|glad you're here|i'm glad you're back|i like having you around|i like having you here|quiet without you|too quiet around here without you|miss my kitten|my kitten had run off|annoying texts)\b|\b(?:kitten|darling)\b",
         {"affection": 2, "shared_experiences": 1, "sylus_affection": 2, "sylus_comfort": 1}, 2),
        ("sylus_concern", "Sylus showed concern", "Sylus noticed Umi's wellbeing, rest, safety, or daily needs.",
         r"\b(?:i was worried about you|i wondered if you were alright|i wanted to make sure you were okay|i noticed you were quiet|i hoped you were getting some rest|go to sleep|close your eyes|you needed it|your body doesn't usually ask|a proper meal|don't push yourself|don't overdo it)\b",
         {"emotional_safety": 2, "trust": 1, "comfort": 2, "sylus_trust": 1, "sylus_comfort": 2}, 2),
        ("sylus_vulnerability", "Sylus let his guard down", "Sylus disclosed something personal or acknowledged that he rarely shares it.",
         r"\b(?:i don't usually tell anyone|i rarely speak about this|i haven't told many people|i suppose i can tell you|there's something i haven't told you|i don't often admit this|i don't usually talk about|i've never told anyone|between you and me|i don't share this with anyone|i wouldn't tell anyone else|i let my guard down|you've earned the truth|i trust you enough to tell you|i don't let people this close)\b",
         {"vulnerability": 2, "trust": 2, "emotional_safety": 1, "comfort": 1, "sylus_trust": 2, "sylus_comfort": 2}, 3),
        ("sylus_trust_breach", "Sylus damaged trust", "Sylus explicitly acknowledged dishonesty or crossing a stated boundary.",
         r"\b(?:i lied to you|i wasn't honest with you|i broke my promise|i went back on my word|i betrayed your trust|i ignored your boundary|i crossed a boundary you set)\b",
         {"trust": -8, "emotional_safety": -7, "commitment": -3, "comfort": -2, "sylus_trust": -8, "sylus_comfort": -2}, -6),
        ("sylus_repair", "Sylus took responsibility", "Sylus acknowledged a mistake or apologised rather than deflecting.",
         r"\b(?:i was wrong|i owe you an apology|i shouldn't have said that|i should have listened|i'm sorry i hurt you)\b",
         {"trust": 2, "emotional_safety": 2, "commitment": 1, "comfort": 1, "sylus_trust": 2, "sylus_comfort": 1}, 3),
        ("sylus_initiative", "Sylus chose to reach out", "Sylus described choosing to check in, make time, or initiate contact.",
         r"\b(?:i wanted to check on you|i made time for you|i thought i'd come find you|i wanted to hear your voice|i decided to call you|i reached out because|i'll still be here when you wake up|i'll be here when you wake up)\b",
         {"commitment": 2, "affection": 1, "sylus_affection": 1, "sylus_comfort": 1}, 2),
        ("sylus_comfort", "Sylus showed comfort and ease", "Sylus invited closeness, offered steady presence, or made room for Umi to speak freely.",
         r"\b(?:come here|stay a little|stay with me|put the phone down|i'm listening|im listening|you can tell me|talk to me|i'm here|im here|we can talk|when you wake up|don't look so worried)\b",
         {"comfort": 2, "emotional_safety": 1, "sylus_comfort": 2, "sylus_affection": 1}, 2),
        ("sylus_curiosity", "Sylus showed personal interest", "Sylus asked about Umi's perspective, experiences, or preferences beyond the immediate task.",
         r"\b(?:i want to know what you think|tell me what happened|i'm interested in what you think|i want to hear about your|what was that like for you|what catches your eye|what about you|how was your day|how are you feeling|how did (?:the|your) (?:interview|exam|meeting|appointment) go|how are you holding up)\b",
         {"familiarity": 2, "shared_experiences": 1, "comfort": 1, "sylus_comfort": 1}, 1),
        ("sylus_playfulness", "Sylus shared playful familiarity", "Sylus teased Umi or responded with relaxed, familiar humour.",
         r"\b(?:smug as ever|you're asking for trouble|you really have no respect|don't lump me in|you'd probably|a bold claim|amusing, isn't it|ha\.\.\. ha ha ha|make me regret|testing my patience)\b",
         {"shared_experiences": 1, "comfort": 1, "sylus_comfort": 1}, 1),
        ("sylus_self_disclosure", "Sylus shared his own life", "Sylus volunteered details about his work, routines, preferences, or what was happening in his world.",
         r"\b(?:i just finished|finished clearing|i've been dealing with|i was handling|i'm overseeing|i spent the day|my work|my schedule|around here without you|kieran brought|i prefer my|i like things with|i enjoy)\b",
         {"familiarity": 1, "shared_experiences": 1, "sylus_trust": 1, "sylus_comfort": 1}, 1),
    ]
    return [(key, title, description, gains, points)
            for key, title, description, pattern, gains, points in rules
            if re.search(pattern, value, re.I)]

def _stage(points: int) -> tuple[int, str, str, int, int]:
    current = STAGES[0]
    next_stage = STAGES[1]
    for index, item in enumerate(STAGES):
        if points >= item[1]:
            current = item
            next_stage = STAGES[min(index + 1, len(STAGES) - 1)]
        else:
            break
    return current[0], current[2], current[3], current[1], next_stage[1]

def _sylus_dimension_gains(gains: dict[str, int]) -> dict[str, int]:
    """Translate evidence from Sylus's own messages into his six reciprocal meters."""
    # Preserve negative evidence too: explicit breaches can lower reciprocal dimensions.
    # The SQL update clamps each result to the valid 0-100 range.
    return {
        "familiarity": int(gains.get("familiarity", 0)),
        "shared_experiences": int(gains.get("shared_experiences", 0)),
        "commitment": int(gains.get("commitment", 0)),
        "vulnerability": int(gains.get("vulnerability", 0)),
        "emotional_safety": int(gains.get("emotional_safety", 0)),
    }


def _record_sylus_dimensions(conn, event_key: str, title: str, description: str, gains: dict[str, int]) -> None:
    """Idempotently backfill Sylus's six additional reciprocal dimensions without changing legacy meters."""
    dimensions = _sylus_dimension_gains(gains)
    inserted = conn.execute(
        "INSERT INTO bond_events (event_key, title, description, source_message_id) "
        "VALUES (%s, %s, %s, NULL) ON CONFLICT (event_key) DO NOTHING RETURNING id",
        (event_key, title, description),
    ).fetchone()
    if not inserted:
        return
    conn.execute(
        "UPDATE bond_state SET "
        "sylus_familiarity=GREATEST(0,LEAST(100,sylus_familiarity+%s)), "
        "sylus_shared_experiences=GREATEST(0,LEAST(100,sylus_shared_experiences+%s)), "
        "sylus_commitment=GREATEST(0,LEAST(100,sylus_commitment+%s)), "
        "sylus_vulnerability=GREATEST(0,LEAST(100,sylus_vulnerability+%s)), "
        "sylus_emotional_safety=GREATEST(0,LEAST(100,sylus_emotional_safety+%s)), updated_at=now() WHERE id=1",
        (dimensions["familiarity"], dimensions["shared_experiences"], dimensions["commitment"],
         dimensions["vulnerability"], dimensions["emotional_safety"]),
    )


def recent_bond_activity(rows, assistant_rows, call_rows, now, zone):
    """Summarize recent activity from each side on the owner's calendar."""
    today = now.astimezone(zone).date()
    days = {
        today - timedelta(days=offset): {
            "date": (today - timedelta(days=offset)).isoformat(),
            "you": 0, "sylus": 0, "calls": 0,
        }
        for offset in reversed(range(14))
    }
    for side, messages in (("you", rows), ("sylus", assistant_rows)):
        for _, _, timestamp in messages:
            day = days.get(timestamp.astimezone(zone).date())
            if day is not None:
                day[side] += 1
    for transcript, started_at in call_rows:
        # Current sessions start with an automatic opener. Count the exchange after it.
        turns = transcript or []
        if turns and turns[0].get("role") == "assistant":
            turns = turns[1:]
        roles = {item.get("role") for item in turns if item.get("text")}
        if not {"user", "assistant"} <= roles:
            continue
        day = days.get(started_at.astimezone(zone).date())
        if day is None:
            continue
        day["calls"] += 1
        for item in turns:
            if not item.get("text"):
                continue
            if item.get("role") == "user":
                day["you"] += 1
            elif item.get("role") == "assistant":
                day["sylus"] += 1
    return list(days.values())


def refresh_bond() -> dict:
    """Backfill unseen user events once, then return the durable relationship state."""
    with connection() as conn:
        # Serialize refreshes before inserting events or updating their aggregate.
        conn.execute("SELECT id FROM bond_state WHERE id=1 FOR UPDATE")
        rows = conn.execute(
            "SELECT id, body, created_at FROM messages WHERE role='user' AND archived_at IS NULL ORDER BY created_at ASC"
        ).fetchall()
        emotion_by_message = {}
        if rows:
            emotion_rows = conn.execute(
                "SELECT trigger_message_id, next_state FROM emotion_events "
                "WHERE trigger_message_id = ANY(%s) ORDER BY created_at ASC",
                ([row[0] for row in rows],),
            ).fetchall()
            emotion_by_message = {
                str(message_id): (next_state if isinstance(next_state, dict) else {})
                for message_id, next_state in emotion_rows
            }
        # Revisit all retained messages, including history before the progression rebasing.
        # Stable event fingerprints make this backfill idempotent.
        for message_id, body, created_at in rows:
            for key, title, description, gains, points in _signals(str(body or "")):
                gains, points = _emotion_shaped_gains(gains, points, key, emotion_by_message.get(str(message_id)))
                # Every distinct message is its own interaction; repeated affection or trust
                # can deepen a relationship when it is genuinely expressed again.
                event_key = "message:" + str(message_id) + ":" + key
                inserted = conn.execute(
                    "INSERT INTO bond_events (event_key, title, description, source_message_id) "
                    "VALUES (%s, %s, %s, %s) ON CONFLICT (event_key) DO NOTHING RETURNING id",
                    (event_key, title, description, message_id),
                ).fetchone()
                if inserted:
                    conn.execute(
                        "UPDATE bond_state SET affection=GREATEST(0,LEAST(100, affection+%s)), trust=GREATEST(0,LEAST(100, trust+%s)), "
                        "familiarity=GREATEST(0,LEAST(100, familiarity+%s)), shared_experiences=GREATEST(0,LEAST(100, shared_experiences+%s)), "
                        "commitment=GREATEST(0,LEAST(100, commitment+%s)), vulnerability=GREATEST(0,LEAST(100, vulnerability+%s)), "
                        "emotional_safety=GREATEST(0,LEAST(100, emotional_safety+%s)), comfort=GREATEST(0,LEAST(100,comfort+%s)), bond_points=GREATEST(0,bond_points+%s), updated_at=now() WHERE id=1",
                        (gains.get("affection",0), gains.get("trust",0), gains.get("familiarity",0),
                         gains.get("shared_experiences",0), gains.get("commitment",0), gains.get("vulnerability",0),
                         gains.get("emotional_safety",0), gains.get("comfort",0), points),
                    )

        # Sylus contributes too: credit evidenced acts in his own replies.
        # One category per day keeps progression meaningful rather than farmable.
        assistant_rows = conn.execute(
            "SELECT id, body, created_at FROM messages WHERE role='assistant' "
            "AND archived_at IS NULL ORDER BY created_at ASC"
        ).fetchall()
        sylus_daily_counts: dict[tuple[str, str], int] = defaultdict(int)
        for assistant_id, assistant_body, assistant_created_at in assistant_rows:
            day_key = assistant_created_at.date().isoformat()
            for key, title, description, gains, points in _sylus_signals(str(assistant_body or "")):
                # Cap each signal family at three distinct assistant bubbles per day.
                # Message IDs make backfill idempotent while allowing the meters to move
                # more than once when genuinely different moments occur.
                count_key = (day_key, key)
                if sylus_daily_counts[count_key] >= 3:
                    continue
                sylus_daily_counts[count_key] += 1
                event_key = "sylus:" + str(assistant_id) + ":" + key
                inserted = conn.execute(
                    "INSERT INTO bond_events (event_key, title, description, source_message_id) "
                    "VALUES (%s, %s, %s, NULL) ON CONFLICT (event_key) DO NOTHING RETURNING id",
                    (event_key, title, description),
                ).fetchone()
                if inserted:
                    conn.execute(
                        "UPDATE bond_state SET affection=GREATEST(0,LEAST(100,affection+%s)), "
                        "trust=GREATEST(0,LEAST(100,trust+%s)), familiarity=GREATEST(0,LEAST(100,familiarity+%s)), "
                        "shared_experiences=GREATEST(0,LEAST(100,shared_experiences+%s)), "
                        "commitment=GREATEST(0,LEAST(100,commitment+%s)), vulnerability=GREATEST(0,LEAST(100,vulnerability+%s)), "
                        "emotional_safety=GREATEST(0,LEAST(100,emotional_safety+%s)), comfort=GREATEST(0,LEAST(100,comfort+%s)), consistency=GREATEST(0,LEAST(100,consistency+%s)), sylus_affection=GREATEST(0,LEAST(100,sylus_affection+%s)), sylus_trust=GREATEST(0,LEAST(100,sylus_trust+%s)), sylus_comfort=GREATEST(0,LEAST(100,sylus_comfort+%s)), "
                        "bond_points=GREATEST(0,bond_points+%s), updated_at=now() WHERE id=1",
                        (gains.get("affection",0), gains.get("trust",0), gains.get("familiarity",0),
                         gains.get("shared_experiences",0), gains.get("commitment",0), gains.get("vulnerability",0),
                         gains.get("emotional_safety",0), gains.get("comfort",0), gains.get("consistency",0), gains.get("sylus_affection",0), gains.get("sylus_trust",0), gains.get("sylus_comfort",0), points),
                    )

        # Independently backfill the six newly introduced Sylus-side dimensions.
        # A versioned event key makes this safe for all historical messages and repeated refreshes.
        sylus_dimension_daily: dict[tuple[str, str], int] = defaultdict(int)
        for assistant_id, assistant_body, assistant_created_at in assistant_rows:
            day_key = assistant_created_at.date().isoformat()
            for key, title, description, gains, _points in _sylus_signals(str(assistant_body or "")):
                cap_key = (day_key, key)
                if sylus_dimension_daily[cap_key] >= 3:
                    continue
                sylus_dimension_daily[cap_key] += 1
                _record_sylus_dimensions(
                    conn, "sylus-dim-v2:" + str(assistant_id) + ":" + key,
                    title, description, gains,
                )

        call_rows = conn.execute("SELECT transcript, started_at FROM call_sessions").fetchall()
        zone_row = conn.execute("SELECT timezone FROM owner_runtime_context WHERE id=1").fetchone()
        activity = recent_bond_activity(
            rows, assistant_rows, call_rows, datetime.now(timezone.utc), owner_zone(zone_row[0] if zone_row else None),
        )
        call_user_count = 0
        call_assistant_count = 0
        call_days = set()
        for transcript, started_at in call_rows:
            call_days.add(started_at.date())
            for item_index, item in enumerate(transcript or []):
                if item.get("role") == "user" and item.get("text"):
                    call_user_count += 1
                    normalized = re.sub(r"\s+", " ", str(item["text"]).casefold()).strip()
                    fingerprint = hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:20]
                    for key, title, description, gains, points in _signals(str(item["text"])):
                        gains, points = _emotion_shaped_gains(gains, points, key, None)
                        event_key = "call:" + started_at.isoformat() + ":" + str(item_index) + ":" + key + ":" + fingerprint
                        inserted = conn.execute(
                            "INSERT INTO bond_events (event_key,title,description,source_message_id) "
                            "VALUES (%s,%s,%s,NULL) ON CONFLICT (event_key) DO NOTHING RETURNING id",
                            (event_key,title,description),
                        ).fetchone()
                        if inserted:
                            conn.execute(
                                "UPDATE bond_state SET affection=GREATEST(0,LEAST(100,affection+%s)), "
                                "trust=GREATEST(0,LEAST(100,trust+%s)), familiarity=GREATEST(0,LEAST(100,familiarity+%s)), "
                                "shared_experiences=GREATEST(0,LEAST(100,shared_experiences+%s)), "
                                "commitment=GREATEST(0,LEAST(100,commitment+%s)), vulnerability=GREATEST(0,LEAST(100,vulnerability+%s)), "
                                "emotional_safety=GREATEST(0,LEAST(100,emotional_safety+%s)), comfort=GREATEST(0,LEAST(100,comfort+%s)), bond_points=GREATEST(0,bond_points+%s), updated_at=now() WHERE id=1",
                                (gains.get("affection",0),gains.get("trust",0),gains.get("familiarity",0),
                                 gains.get("shared_experiences",0),gains.get("commitment",0),gains.get("vulnerability",0),
                                 gains.get("emotional_safety",0),gains.get("comfort",0),points),
                            )
                elif item.get("role") == "assistant":
                    call_assistant_count += 1
                    for key, title, description, gains, points in _sylus_signals(str(item.get("text") or "")):
                        event_key = "sylus-call:" + started_at.date().isoformat() + ":" + key
                        inserted = conn.execute(
                            "INSERT INTO bond_events (event_key,title,description,source_message_id) "
                            "VALUES (%s,%s,%s,NULL) ON CONFLICT (event_key) DO NOTHING RETURNING id",
                            (event_key,title,description),
                        ).fetchone()
                        if inserted:
                            conn.execute(
                                "UPDATE bond_state SET affection=GREATEST(0,LEAST(100,affection+%s)), "
                                "trust=GREATEST(0,LEAST(100,trust+%s)), familiarity=GREATEST(0,LEAST(100,familiarity+%s)), "
                                "shared_experiences=GREATEST(0,LEAST(100,shared_experiences+%s)), "
                                "commitment=GREATEST(0,LEAST(100,commitment+%s)), vulnerability=GREATEST(0,LEAST(100,vulnerability+%s)), "
                                "emotional_safety=GREATEST(0,LEAST(100,emotional_safety+%s)), comfort=GREATEST(0,LEAST(100,comfort+%s)), consistency=GREATEST(0,LEAST(100,consistency+%s)), sylus_affection=GREATEST(0,LEAST(100,sylus_affection+%s)), sylus_trust=GREATEST(0,LEAST(100,sylus_trust+%s)), sylus_comfort=GREATEST(0,LEAST(100,sylus_comfort+%s)), "
                                "bond_points=GREATEST(0,bond_points+%s), updated_at=now() WHERE id=1",
                                (gains.get("affection",0),gains.get("trust",0),gains.get("familiarity",0),
                                 gains.get("shared_experiences",0),gains.get("commitment",0),gains.get("vulnerability",0),
                                 gains.get("emotional_safety",0),gains.get("comfort",0),gains.get("consistency",0),gains.get("sylus_affection",0),gains.get("sylus_trust",0),gains.get("sylus_comfort",0),points),
                            )

        # Include historical voice-call replies in Sylus's additional dimensions too.
        sylus_call_dimension_daily: dict[tuple[str, str], int] = defaultdict(int)
        for transcript, started_at in call_rows:
            for item_index, item in enumerate(transcript or []):
                if item.get("role") != "assistant" or not item.get("text"):
                    continue
                day_key = started_at.date().isoformat()
                for key, title, description, gains, _points in _sylus_signals(str(item["text"])):
                    cap_key = (day_key, key)
                    if sylus_call_dimension_daily[cap_key] >= 3:
                        continue
                    sylus_call_dimension_daily[cap_key] += 1
                    _record_sylus_dimensions(
                        conn, "sylus-call-dim-v2:" + started_at.isoformat() + ":" + str(item_index) + ":" + key,
                        title, description, gains,
                    )

        user_count = len(rows) + call_user_count
        turns = min(user_count, conn.execute(
            "SELECT count(*) FROM messages WHERE role='assistant' AND archived_at IS NULL"
        ).fetchone()[0] + call_assistant_count)
        active_days = len({r[2].date() for r in rows if r[2]} | call_days)
        # Time together adds a gentle sense of continuity, but emotional moments drive the bond.
        activity_timestamps = [r[2] for r in rows if r[2]] + [r[1] for r in call_rows if r[1]]
        last_activity = max(activity_timestamps, default=None)
        inactive_days = max(0, (datetime.now(timezone.utc).date() - last_activity.date()).days) if last_activity else 0
        time_decay = 0.5 ** (inactive_days / 180)
        consistency = _clamp(min(100, active_days * 4) * time_decay)
        familiarity_from_time = min(100, active_days * 1.5)
        activity_points = active_days * 2
        # Sylus's consistency is based on days he actually replied, including voice calls,
        # rather than copied from the owner's activity or inferred from a single warm message.
        sylus_active_dates = {r[2].date() for r in assistant_rows if r[2]}
        sylus_call_sessions = 0
        for transcript, started_at in call_rows:
            if started_at and any(
                item.get("role") == "assistant" and item.get("text") for item in (transcript or [])
            ):
                sylus_active_dates.add(started_at.date())
                sylus_call_sessions += 1
        sylus_active_days = len(sylus_active_dates)
        owner_active_dates = {r[2].date() for r in rows if r[2]} | call_days
        shared_active_days = len(sylus_active_dates & owner_active_dates)
        # Decay Sylus's consistency from his own latest reply, not the owner's latest message.
        sylus_activity_timestamps = [r[2] for r in assistant_rows if r[2]]
        sylus_activity_timestamps.extend(
            started_at for transcript, started_at in call_rows
            if started_at and any(item.get("role") == "assistant" and item.get("text") for item in (transcript or []))
        )
        last_sylus_activity = max(sylus_activity_timestamps, default=None)
        sylus_inactive_days = max(0, (datetime.now(timezone.utc).date() - last_sylus_activity.date()).days) if last_sylus_activity else 0
        sylus_time_decay = 0.5 ** (sylus_inactive_days / 180)
        sylus_consistency = _clamp(min(100, sylus_active_days * 4) * sylus_time_decay)
        # Familiarity grows through sustained two-way conversation, with diminishing returns.
        # Shared experiences count completed voice sessions and days on which both sides spoke.
        sylus_turn_count = len(assistant_rows) + call_assistant_count
        sylus_familiarity_floor = min(45, round(5 * log1p(sylus_turn_count)) + min(15, sylus_active_days * 2))
        sylus_shared_experiences_floor = min(45, sylus_call_sessions * 3 + shared_active_days * 2)
        conn.execute(
            "UPDATE bond_state SET familiarity=GREATEST(%s,familiarity), consistency=%s, "
            "sylus_familiarity=GREATEST(sylus_familiarity,%s), "
            "sylus_shared_experiences=GREATEST(sylus_shared_experiences,%s), "
            "sylus_consistency=%s, bond_points=GREATEST(bond_points, %s), "
            "total_user_messages=%s, total_shared_turns=%s WHERE id=1",
            (familiarity_from_time, consistency, sylus_familiarity_floor,
             sylus_shared_experiences_floor, sylus_consistency, activity_points, user_count, turns),
        )
        state = conn.execute(
            "SELECT affection, trust, familiarity, shared_experiences, commitment, vulnerability, "
            "emotional_safety, consistency, bond_points, level, stage, summary, milestones, "
            "total_user_messages, total_shared_turns, updated_at, progression_started_at, comfort, sylus_affection, sylus_trust, sylus_comfort, sylus_familiarity, sylus_shared_experiences, sylus_commitment, sylus_vulnerability, sylus_emotional_safety, sylus_consistency FROM bond_state WHERE id=1"
        ).fetchone()
        points = int(state[8] or 0)
        level, stage, summary, floor_points, next_points = _stage(points)
        points_progress = 100 if level == 12 else _clamp((points-floor_points) / max(1, next_points-floor_points) * 100)
        progress = points_progress
        # Dimension-only idempotency markers are internal bookkeeping, not user-facing moments.
        # Keep them out of the timeline and contribution totals while retaining their uniqueness
        # guarantees for historical backfills.
        milestones = conn.execute(
            "SELECT event_key, title, description, created_at FROM bond_events "
            "WHERE event_key NOT LIKE 'sylus-dim-v2:%' "
            "AND event_key NOT LIKE 'sylus-call-dim-v2:%' "
            "ORDER BY created_at DESC"
        ).fetchall()
        sylus_contribution_count = sum(1 for r in milestones if str(r[0]).startswith(("sylus:", "sylus-call:")))
        owner_contribution_count = sum(1 for r in milestones if str(r[0]).startswith(("message:", "call:")))
        milestone_list = [
            {"key":r[0], "title":r[1], "description":r[2], "date":r[3].isoformat()}
            for r in reversed(milestones)
        ]
        conn.execute(
            "UPDATE bond_state SET level=%s, stage=%s, summary=%s, milestones=%s::jsonb, updated_at=now() WHERE id=1",
            (level, stage, summary, __import__("json").dumps(milestone_list)),
        )
        updated = conn.execute("SELECT updated_at FROM bond_state WHERE id=1").fetchone()[0]
    return {
        "affection":state[0], "trust":state[1], "familiarity":state[2], "shared_experiences":state[3],
        "commitment":state[4], "vulnerability":state[5], "emotional_safety":state[6],
        "consistency":consistency, "comfort":state[17], "sylus_affection":state[18], "sylus_trust":state[19], "sylus_comfort":state[20], "sylus_familiarity":state[21], "sylus_shared_experiences":state[22], "sylus_commitment":state[23], "sylus_vulnerability":state[24], "sylus_emotional_safety":state[25], "sylus_consistency":state[26], "bond_points":points, "level":level, "level_progress":progress,
        "points_to_next_level":max(0,next_points-points) if level < 12 else 0,
        "stage":stage, "summary":summary, "next_stage":STAGES[level][2] if level < 12 else "The deepest bond",
        "all_stages":[{"level":item[0],"name":item[2],"threshold":item[1]} for item in STAGES],
        "milestones":milestone_list, "recent_activity": activity,
        "total_user_messages":state[13], "total_shared_turns":state[14], "your_contributions":owner_contribution_count, "sylus_contributions":sylus_contribution_count,
        "updated_at":updated.isoformat(),
    }
