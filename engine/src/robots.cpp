#include "sixty/robots.hpp"

#include <algorithm>
#include <cstdlib>

namespace sixty {
namespace {
constexpr std::int32_t kWindow = 25;
constexpr std::int32_t kRead = 40;
}  // namespace

Habits usual_habits(RobotKind kind) {
  Habits h;
  if (kind == RobotKind::Reader || kind == RobotKind::Chaser) {  // quick, still one button at a time
    h.reaction = 40;
    h.decide_every = 15;
    h.press_every = 6;
  }
  if (kind == RobotKind::Masher) h.press_every = 0;  // it presses by itself, twice a second or more
  return h;
}

Habits slow_habits() {
  Habits h;
  h.reaction = 90;
  h.decide_every = 40;
  h.press_every = 30;
  h.wide = 3;
  return h;
}

bool Robot::burst(std::int32_t seen) const {
  const auto n = static_cast<std::size_t>(h_.burst_trades);
  return hits_.size() >= n && hits_[hits_.size() - n].step > seen - kWindow;
}

std::int32_t Robot::direction(std::int32_t seen) const {
  std::int32_t net = 0;
  std::int32_t count = 0;
  for (auto it = hits_.rbegin(); it != hits_.rend() && it->step > seen - kRead; ++it, ++count) net += it->side;
  if (100 * std::abs(net) < h_.one_way * count) return 0;
  return net > 0 ? 1 : -1;
}

void Robot::aim(Game& game, std::int32_t width, Price skew) {
  goal_width_ = width;
  goal_skew_ = std::clamp(skew, -kMaxSkew, kMaxSkew);
  if (h_.press_every == 0) game.set_quotes(goal_width_, goal_skew_);
}

// One button at a time, the way a person does it.
void Robot::press(Game& game) const {
  if (h_.press_every == 0 || game.now() % h_.press_every != 0) return;
  const std::int32_t w = std::clamp(goal_width_ - game.width_index(), -1, 1);
  const Price gap = goal_skew_ - game.skew();
  const Price k = w != 0 || std::abs(gap) < kSkewStep ? 0 : gap > 0 ? kSkewStep : -kSkewStep;
  if (w != 0 || k != 0) game.set_quotes(game.width_index() + w, game.skew() + k);
}

// The stock as it was one reaction ago for a robot with fingers.
Qty Robot::known_position(const Game& game) const {
  Qty position = game.position();
  if (h_.press_every == 0) return position;
  const auto& fills = game.fills();
  for (auto it = fills.rbegin(); it != fills.rend() && it->step > game.now() - h_.reaction; ++it) position -= it->sign * it->qty;
  return position;
}

void Robot::act(Game& game) {
  const std::int32_t seen = game.now() - h_.reaction;
  const auto& tape = game.tape();
  for (; next_ < tape.size() && tape[next_].step <= seen; ++next_)
    if (hits_.empty() || hits_.back().step != tape[next_].step)
      hits_.push_back({tape[next_].step, tape[next_].trade.taker_side == Side::Buy ? 1 : -1});
  press(game);
  if (game.now() % h_.decide_every != 0) return;

  switch (kind_) {
    case RobotKind::Distant:
      aim(game, static_cast<std::int32_t>(kWidths.size()) - 1, 0);
      break;
    case RobotKind::Balanced:
      aim(game, h_.calm_width, -known_position(game) / h_.lean);
      break;
    case RobotKind::Attentive:
      if (burst(seen)) wide_until_ = game.now() + h_.stay_wide;
      aim(game, game.now() < wide_until_ ? h_.wide : h_.calm_width, -known_position(game) / h_.lean);
      break;
    case RobotKind::Reader:
    case RobotKind::Apprentice:
      if (burst(seen) && direction(seen) != 0) wide_until_ = game.now() + h_.stay_wide;
      if (game.now() < wide_until_) aim(game, h_.wide, 0);
      else aim(game, h_.calm_width, -known_position(game) / h_.lean);
      break;
    case RobotKind::Chaser:
      if (burst(seen) && direction(seen) != 0) {
        chase_ = direction(seen);
        wide_until_ = game.now() + h_.stay_wide;
      }
      if (game.now() < wide_until_) aim(game, 0, chase_ * kMaxSkew);
      else aim(game, h_.calm_width, -known_position(game) / h_.lean);
      break;
    case RobotKind::Masher: {
      const std::int32_t key = rng_.below(4);
      game.set_quotes(game.width_index() + (key == 0) - (key == 1), game.skew() + kSkewStep * ((key == 2) - (key == 3)));
      break;
    }
    case RobotKind::Still:
    case RobotKind::Count:
      break;
  }
}

Game play(RobotKind kind, std::uint64_t seed, const Params& params, const Habits& habits) {
  Game game(seed, params);
  Robot robot(kind, habits, seed);
  while (!game.done()) {
    robot.act(game);
    game.step();
  }
  return game;
}

Game play(RobotKind kind, std::uint64_t seed) { return play(kind, seed, {}, usual_habits(kind)); }

}  // namespace sixty
