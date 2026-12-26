// Optional native oracle for the audio estimator. No browser build dependencies.
#include "biomech/locomotion.hpp"
#include <cstdio>

int main() {
  using namespace tt;
  using biomech::Support;
  for (int side = 0; side < 2; ++side)
  for (int split = 0; split <= 1; ++split) {
    for (int scenario = 0; scenario < 5; ++scenario) {
      PlayerState player{};
      player.position = {0, 0, side == 0 ? 2.15 : -2.15};
      biomech::Motion motion{};
      for (int tick = 0; tick <= 960; ++tick) {
        InputCommand command{};
        const int phase = tick % 240;
        switch (scenario) {
          case 0: command.moveX = phase < 120 ? .19 : -.19; break;
          case 1: command.moveX = phase < 100 ? .55 : phase < 120 ? 0 : phase < 220 ? -.55 : 0; break;
          case 2: command.moveX = phase < 120 ? 1 : -1; break;
          case 3: command.moveZ = phase < 120 ? .8 : -.8; break;
          case 4:
            command.moveZ = phase < 120 ? .36 : -.36;
            command.moveX = phase < 120 ? .67 : -.67;
            break;
        }
        const auto old = motion.support;
        if (side) command.moveZ *= -1;
        if (tick) biomech::step(motion, player, side, command, split && phase == 1);
        const bool alternating = (old == Support::left && motion.support == Support::right)
                              || (old == Support::right && motion.support == Support::left);
        const bool plant = old == Support::flight && motion.support == Support::both;
        std::printf("%d,%d,%d,%.16g,%.16g,%d,%d,%.12g\n", split, scenario, tick,
                    player.position.x, player.position.z, plant ? 2 : alternating ? 1 : 0, side,
                    (side == 0 ? 1 : -1) * (motion.support == Support::left ? -1 : 1) * motion.stanceWidth / 2);
      }
    }
  }
}
