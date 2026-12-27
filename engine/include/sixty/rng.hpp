#pragma once
#include <cstdint>

namespace sixty {

// PCG32 (O'Neill). Written here because the standard distributions may give
// different draws on different platforms, which would break replays.
class Rng {
 public:
  constexpr Rng(std::uint64_t seed, std::uint64_t stream) : inc_((stream << 1U) | 1U) {
    next();
    state_ += seed;
    next();
  }

  constexpr std::uint32_t next() {
    const std::uint64_t old = state_;
    state_ = old * 6364136223846793005ULL + inc_;
    const auto x = static_cast<std::uint32_t>(((old >> 18U) ^ old) >> 27U);
    const auto rot = static_cast<std::uint32_t>(old >> 59U);
    return (x >> rot) | (x << ((32U - rot) & 31U));
  }

  // Integer in [0, n). Always consumes exactly one draw, so that two games on
  // the same seed stay aligned whatever the player does. The bias is < n / 2^32.
  constexpr std::int32_t below(std::int32_t n) {
    return static_cast<std::int32_t>((std::uint64_t{next()} * static_cast<std::uint64_t>(n)) >> 32U);
  }

  // Bell-shaped integer, mean 0, standard deviation close to 256.
  constexpr std::int32_t bell() {
    std::int32_t sum = 0;
    for (int i = 0; i < 4; ++i) sum += below(444);
    return sum - 2 * 443;
  }

 private:
  std::uint64_t state_ = 0;
  std::uint64_t inc_;
};

}  // namespace sixty
