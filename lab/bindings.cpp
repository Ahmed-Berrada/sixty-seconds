#include <nanobind/nanobind.h>
#include <nanobind/stl/tuple.h>
#include <nanobind/stl/vector.h>

#include <stdexcept>
#include <tuple>

#include "sixty/robots.hpp"

namespace nb = nanobind;
using namespace sixty;

namespace {
// total, spread, adverse, inventory (half ticks times lots), fills, fingerprint
using Row = std::tuple<std::int64_t, std::int64_t, std::int64_t, std::int64_t, std::int64_t, std::uint64_t>;

Row row(const Game& g) {
  const Result r = g.result();
  return {r.total, r.spread, r.adverse, r.inventory, static_cast<std::int64_t>(g.fills().size()), g.fingerprint()};
}
}  // namespace

NB_MODULE(_engine, m) {
  nb::class_<Habits>(m, "Habits")
      .def(nb::init<>())
      .def_rw("reaction", &Habits::reaction)
      .def_rw("calm_width", &Habits::calm_width)
      .def_rw("burst_trades", &Habits::burst_trades)
      .def_rw("stay_wide", &Habits::stay_wide)
      .def_rw("lean", &Habits::lean)
      .def_rw("decide_every", &Habits::decide_every);

  m.attr("RULES_VERSION") = kRulesVersion;
  m.attr("START_WIDTH") = kStartWidth;
  m.attr("WIDTHS") = nb::cast(std::vector<Price>(kWidths.begin(), kWidths.end()));

  m.def("play_robot", [](int kind, std::uint64_t seed, const Habits& h) {
    if (kind < 0 || kind >= static_cast<int>(RobotKind::Count)) throw std::invalid_argument("unknown robot");
    if (h.decide_every < 1 || h.lean < 1 || h.burst_trades < 1) throw std::invalid_argument("habits must be positive");
    return row(play(static_cast<RobotKind>(kind), seed, {}, h));
  }, nb::arg("kind"), nb::arg("seed"), nb::arg("habits") = Habits{}, nb::call_guard<nb::gil_scoped_release>());

  m.def("play_fixed", [](int width, std::uint64_t seed) {
    Game g(seed);
    g.set_quotes(width, 0);
    g.run_to_end();
    return row(g);
  }, nb::arg("width"), nb::arg("seed"), nb::call_guard<nb::gil_scoped_release>());
}
