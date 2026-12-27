#include "sixty/robots.hpp"

#include <algorithm>

namespace sixty {
namespace {
constexpr std::int32_t kWindow = 25;
constexpr std::int32_t kWideIndex = 8;
}  // namespace

void Robot::act(Game& game) {
  const std::int32_t seen = game.now() - h_.reaction;
  const auto& tape = game.tape();
  for (; next_ < tape.size() && tape[next_].step <= seen; ++next_)
    if (hits_.empty() || hits_.back() != tape[next_].step) hits_.push_back(tape[next_].step);
  if (game.now() % h_.decide_every != 0) return;

  switch (kind_) {
    case RobotKind::Distant:
      game.set_quotes(static_cast<std::int32_t>(kWidths.size()) - 1, 0);
      break;
    case RobotKind::Balanced:
      game.set_quotes(h_.calm_width, -game.position() / h_.lean);
      break;
    case RobotKind::Attentive:
      if (const auto n = static_cast<std::size_t>(h_.burst_trades); hits_.size() >= n && hits_[hits_.size() - n] > seen - kWindow)
        wide_until_ = game.now() + h_.stay_wide;
      game.set_quotes(game.now() < wide_until_ ? kWideIndex : h_.calm_width, -game.position() / h_.lean);
      break;
    case RobotKind::Still:
    case RobotKind::Count:
      break;
  }
}

Game play(RobotKind kind, std::uint64_t seed, const Params& params, const Habits& habits) {
  Game game(seed, params);
  Robot robot(kind, habits);
  while (!game.done()) {
    robot.act(game);
    game.step();
  }
  return game;
}

}  // namespace sixty
