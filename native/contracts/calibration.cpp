// Static positions for independent front-end builds. Replaced when the
// engine department's translation units are present.
#include "contracts/studio.hpp"

namespace tt::engine {
void reset(Snapshot& s, std::uint32_t) {
  s = Snapshot{};
  s.players[0] = {{0, 0, 1.85}, {.32, .94, 1.55}, {0, 1, 0, 0}};
  s.players[1] = {{0, 0, -1.85}, {-.32, .94, -1.55}, {}};
  s.ball.position = {.22, .95, 1.25};
}

void step(Snapshot& s, const InputCommand&, Events&) {
  ++s.tick;
}
}
