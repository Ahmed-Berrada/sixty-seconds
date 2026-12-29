import pytest

from sixty_lab import _engine as engine
from sixty_lab import study


@pytest.fixture(scope="module")
def games():
    return study.run(range(1, 41))


def test_the_study_covers_every_player(games):
    # The balance itself is checked by `sixty-lab`, on a thousand markets.
    table = study.summary(games)
    assert list(table.index) == study.ROBOTS + list(study.RULES)
    assert study.verdicts(table)


def test_the_first_minutes_are_calm():
    seeds = [int(line) for line in study.PICKED.read_text().split()]
    assert len(set(seeds)) == study.PICKED_COUNT
    slow, rival = study.ROBOTS.index("slow"), study.ROBOTS.index("rival")
    for seed in seeds[:20]:
        assert 0 < engine.play_robot(slow, seed)[0] < engine.play_robot(rival, seed)[0]


def test_the_parts_make_the_total(games):
    assert (games["spread"] + games["adverse"] + games["inventory"] + games["exits"] == games["total"]).all()


def test_same_seed_same_game():
    assert engine.play_robot(3, 7) == engine.play_robot(3, 7)


def test_nonsense_is_refused():
    with pytest.raises(ValueError):
        engine.play_robot(len(study.ROBOTS), 1)
