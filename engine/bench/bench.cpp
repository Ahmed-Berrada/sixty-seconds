// Throughput with Google Benchmark, then per-operation percentiles, because an
// average hides the slow operations.
#include <benchmark/benchmark.h>

#include <algorithm>
#include <chrono>
#include <cstdio>
#include <vector>

#include "sixty/robots.hpp"

using namespace sixty;

namespace {
void WholeGame(benchmark::State& state) {
  std::uint64_t seed = 1;
  for (auto _ : state) benchmark::DoNotOptimize(play(RobotKind::Attentive, seed++).fingerprint());
  state.SetItemsProcessed(state.iterations() * kSteps);
}
BENCHMARK(WholeGame)->Unit(benchmark::kMillisecond);

void percentiles() {
  using Clock = std::chrono::steady_clock;
  constexpr int kOps = 1'000'000;
  Book book(0, 200);
  Rng rng(1, 1);
  std::vector<Trade> trades;
  std::vector<OrderId> ids;
  std::vector<std::int64_t> ns;
  std::vector<std::int64_t> empty;
  ns.reserve(kOps);
  for (int i = 0; i < kOps; ++i) {
    const auto a = Clock::now();
    const auto b = Clock::now();
    empty.push_back(std::chrono::nanoseconds(b - a).count());
  }
  for (int i = 0; i < kOps; ++i) {
    trades.clear();
    const bool remove = ids.size() > 400;
    const Side side = rng.below(2) == 0 ? Side::Buy : Side::Sell;
    const Price price = 100 + (side == Side::Buy ? -1 : 1) * (rng.below(30) - 3);
    const Qty qty = 1 + rng.below(5);
    std::size_t k = 0;
    if (remove) k = static_cast<std::size_t>(rng.below(static_cast<std::int32_t>(ids.size())));
    const auto a = Clock::now();
    OrderId id = kNoOrder;
    if (remove) book.cancel(ids[k]);
    else id = book.submit(side, price, qty, Owner::Maker, true, trades);
    const auto b = Clock::now();
    ns.push_back(std::chrono::nanoseconds(b - a).count());
    if (remove) { ids[k] = ids.back(); ids.pop_back(); }
    if (id != kNoOrder) ids.push_back(id);
  }
  const auto at = [](std::vector<std::int64_t>& v, double p) {
    std::sort(v.begin(), v.end());
    return static_cast<long>(v[static_cast<std::size_t>(p * static_cast<double>(v.size() - 1))]);
  };
  std::printf("book operation, ns: p50 %ld  p99 %ld  p99.9 %ld  (reading the clock alone: p50 %ld)\n",
              at(ns, 0.5), at(ns, 0.99), at(ns, 0.999), at(empty, 0.5));
}
}  // namespace

int main(int argc, char** argv) {
  benchmark::Initialize(&argc, argv);
  benchmark::RunSpecifiedBenchmarks();
  percentiles();
  return 0;
}
