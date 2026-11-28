import os

os.environ.setdefault("DATABASE_URL", "postgresql://test:test@127.0.0.1:5432/test")
os.environ.setdefault("SYLUS_OWNER_TOKEN", "ci-test-owner-token")

from app.chat_service import classify_explicit_event, split_reply_bubbles
from app.emotion import EmotionState


def test_only_clear_first_person_distress_is_classified():
    assert classify_explicit_event("I'm overwhelmed today") == ("user_distressed", 0.7)
    assert classify_explicit_event("The exam was difficult") == (None, 0.0)


def test_success_and_trust_signals_are_distinct():
    assert classify_explicit_event("I finally submitted my thesis") == ("user_reached_goal", 0.8)
    assert classify_explicit_event("I trust you") == ("meaningful_trust", 0.65)


def test_neutral_message_does_not_force_an_emotion():
    assert classify_explicit_event("Can you explain this code?") == (None, 0.0)

def test_explicit_disappointment_has_its_own_signal():
    assert classify_explicit_event("I'm disappointed") == ("disappointment", 0.75)


def test_memory_terms_remove_filler_and_deduplicate():
    from app.chat_service import extract_memory_terms
    assert extract_memory_terms("Can you tell me about my research and my research goals?") == ["tell", "research", "goals"]


def test_memory_terms_keep_unicode_words():
    from app.chat_service import extract_memory_terms
    assert extract_memory_terms("আমার research preference") == ["আমার", "research", "preference"]


def test_memory_terms_ignore_short_or_empty_queries():
    from app.chat_service import extract_memory_terms
    assert extract_memory_terms("I am in it") == []


def test_common_typo_for_within_reach_is_normalized():
    from app.chat_service import extract_memory_terms
    assert extract_memory_terms("What happened in withen reach card?") == ["within", "reach"]


def test_memory_card_filler_words_do_not_drown_out_card_title():
    from app.chat_service import extract_memory_terms
    assert extract_memory_terms("Tell me about the Within Reach memory card") == ["tell", "within", "reach"]



def test_proactive_time_guard_rejects_evening_reference_during_owner_morning():
    from app.chat_service import _proactive_time_reference_is_consistent
    clock = "Current owner-local time: Friday, 2026-11-20 08:14:00 (Asia/Dhaka)."
    assert not _proactive_time_reference_is_consistent(
        ["Hope your evening's treating you better than my ledgers."], clock
    )


def test_proactive_time_guard_allows_evening_reference_during_owner_evening():
    from app.chat_service import _proactive_time_reference_is_consistent
    clock = "Current owner-local time: Friday, 2026-11-20 19:14:00 (Asia/Dhaka)."
    assert _proactive_time_reference_is_consistent(
        ["Hope your evening is treating you well."], clock
    )


def test_proactive_time_guard_does_not_reject_past_evening_reference():
    from app.chat_service import _proactive_time_reference_is_consistent
    clock = "Current owner-local time: Friday, 2026-11-20 08:14:00 (Asia/Dhaka)."
    assert _proactive_time_reference_is_consistent(
        ["You were up late last night, weren't you?"], clock
    )



def test_n109_pressure_and_recovery_have_separate_stress_signals():
    assert classify_explicit_event("You sound stressed. Is something wrong at Onychinus?") == ("n109_pressure", 0.75)
    assert classify_explicit_event("Did things settle at N109?") == ("n109_relief", 0.7)
    assert classify_explicit_event("Take a break and get some rest.") == ("rest", 0.7)


def test_stress_changes_sylus_delivery_and_decays_toward_baseline():
    state = EmotionState()
    state.apply("n109_pressure", 0.9)
    assert state.stress > 0.45
    assert "pressure" in state.style_directive().lower() or state.stress >= 0.72
    stressed = state.stress
    state.decay(factor=0.96)
    assert state.stress < stressed
    assert state.stress > 0.45


def test_json_array_reply_is_unwrapped_into_clean_bubbles():
    raw = '["Boring? Never. Though that convention sounds exhausting.", "I would rather hear about it from you."]'
    assert split_reply_bubbles(raw) == [
        "Boring? Never. Though that convention sounds exhausting.",
        "I would rather hear about it from you.",
    ]


def test_reply_spacing_is_repaired_without_removing_markdown_emphasis():
    assert split_reply_bubbles("*Mephisto* has sharp eyes. Rainy day.") == [
        "*Mephisto* has sharp eyes. Rainy day."
    ]
    assert split_reply_bubbles("A sharp observation.Rainy day.") == [
        "A sharp observation. Rainy day."
    ]


def test_call_transcript_can_signal_worry_anger_and_reassurance():
    assert classify_explicit_event("I don’t feel safe.") == ("user_distressed", 0.9)
    assert classify_explicit_event("They humiliated me at work.") == ("unfair_harm", 0.9)
    assert classify_explicit_event("I got home safely.") == ("reassurance_received", 0.6)
