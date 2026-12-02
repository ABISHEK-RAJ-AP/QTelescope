from app.analytics.physics_sanity import coherence_sanity_flags


def test_t2_within_2t1_ok():
    assert coherence_sanity_flags(100.0, 150.0) == []


def test_t2_exceeds_2t1_flagged():
    assert "T2_EXCEEDS_2T1" in coherence_sanity_flags(50.0, 120.0)