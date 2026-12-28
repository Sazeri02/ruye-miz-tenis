// Keep the real serializer and native --trace entry point. Include the bridge
// in this translation unit so we check its definitions, not copied prototypes.
#include "contracts/bridge.cpp"
#include <cassert>
#include <iterator>
#include <type_traits>

static_assert(std::is_same_v<decltype(tt_hz), int()>);
static_assert(std::is_same_v<decltype(tt_reset), const double*(std::uint32_t)>);
static_assert(std::is_same_v<decltype(tt_step),
    const double*(double, double, double, double, double, double, int, int)>);
static_assert(std::extent_v<decltype(tt::Events::items)> == 16);

namespace tt::engine {
// The replay export has its own v1 writer. Feed it the same unencoded values
// as the live bridge without depending on the simulation's replay history.
static Snapshot latest;
static Events batch;

bool review(std::uint32_t tick, double alpha, Snapshot& s, Events& out) noexcept {
  if (tick != latest.tick || alpha != 1) return false;
  s = latest;
  out = batch;
  return true;
}

// Replace only the simulation. Write by field name and use named enums, so
// the packet does not depend on gameplay, timing or the installed departments.
void reset(Snapshot& s, std::uint32_t seed) {
  assert(tt_hz() == 240);
  s.ball.position.x = seed;
  latest = s;
  batch = {};
}

void step(Snapshot& s, const InputCommand& c, Events& out) {
  constexpr Phase phases[] = {Phase::ready, Phase::rally, Phase::point, Phase::game, Phase::match};
  constexpr Kind kinds[] = {Kind::paddle, Kind::table, Kind::net, Kind::floor, Kind::serve,
                           Kind::point, Kind::let, Kind::game, Kind::match};
  constexpr int counts[] = {0, 16, 0, 1, 3};

  const auto frame = s.tick;
  assert(frame < std::size(phases));
  assert(out.count == 0);
  s.phase = phases[frame];
  s.tick = frame == 4 ? UINT32_MAX : frame + 1;
  s.server = frame % 2;
  s.score[0] = 10;
  s.score[1] = 12;
  s.games[0] = 2;
  s.games[1] = 3;

  // Echo the actual command passed to the engine after bridge normalization.
  s.ball.position = {c.moveX, c.moveZ, c.aimX};
  s.ball.velocity = {c.aimZ, c.power, c.spin};
  s.ball.spin = {double(c.swing), double(c.serve), -17.125};
  s.players[0] = {{18, 19, 20}, {21, 22, 23}, {24, 25, 26, 27}};
  s.players[1] = {{28, 29, 30}, {31, 32, 33}, {34, 35, 36, 37}};

  // The caller must clear the previous batch, including after a full packet.
  for (int i = 0; i < counts[frame]; ++i) {
    out.items[out.count++] = {s.tick, kinds[i % std::size(kinds)], i % 2,
                              {i + .125, -i - .25, i + .375}, i + .5};
  }
  latest = s;
  batch = out;
}
} // namespace tt::engine
