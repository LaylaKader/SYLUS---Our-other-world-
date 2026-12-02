from app.image_delivery import extract_image_directive, extract_link_directive


def test_duplicate_image_directives_never_leak_into_reply():
    text = "Here you go. [[SYLUS_IMAGE: portrait one]] [[SYLUS_IMAGE: portrait two]]"
    clean, prompt = extract_image_directive(text)
    assert clean == "Here you go."
    assert prompt == "portrait one"
    assert "[[SYLUS_IMAGE:" not in clean


def test_duplicate_link_directives_never_leak_into_reply():
    text = "Found it. [[SYLUS_LINK: music]] [[SYLUS_LINK: artwork]]"
    clean, query = extract_link_directive(text)
    assert clean == "Found it."
    assert query == "music"
    assert "[[SYLUS_LINK:" not in clean
