import pytest

from sixty_lab import _engine as engine
from sixty_lab import study


@pytest.fixture(scope="module")
def games():
    return study.run(300)


def test_the_market_is_balanced(games):
    checks = study.verdicts(study.summary(games))
    assert all(checks.values()), checks


def test_no_fixed_distance_is_a_winning_plan(games):
    table = study.summary(games)
    widths = table[table.index.str.startswith("width")]
    assert (widths["wins %"] < 60).all()
    assert (widths["median"] < 0.1 * table.loc["attentive", "median"]).all()


def test_the_parts_make_the_total(games):
    assert (games["spread"] + games["adverse"] + games["inventory"] == games["total"]).all()


def test_same_seed_same_game():
    assert engine.play_robot(3, 7) == engine.play_robot(3, 7)
    assert engine.play_robot(0, 7) == engine.play_fixed(engine.START_WIDTH, 7)


def test_nonsense_is_refused():
    with pytest.raises(ValueError):
        engine.play_robot(9, 1)
