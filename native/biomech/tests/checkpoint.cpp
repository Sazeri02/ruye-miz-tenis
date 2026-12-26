// Optional integration probe. Requires the complete engine and match adapters.
#include "engine/engine.hpp"

#include <cassert>
#include <cstdio>
#include <tuple>

using namespace tt;

namespace {
auto pose(const biomech::Motion& m) {
  return std::make_tuple(m.velocity.x, m.velocity.z, m.acceleration.x, m.acceleration.z,
                         m.driveRequest.x, m.driveRequest.z, m.gait, m.support, m.stepPhase,
                         m.balance, m.rightLoad, m.forefootLoad, m.forwardShift, m.shiftVelocity,
                         m.compression, m.compressionVelocity, m.stanceWidth, m.plantTicks, m.depthPlant,
                         m.lift, m.airborne, m.splitTicks, m.strokeTicks, m.strokeDrive,
                         m.stepIn, m.strokeLoad, m.service, m.recoveringGrip);
}

engine::Checkpoint advance(engine::Simulation& sim) {
  auto result = sim.frame(4166667, [](unsigned tick) {
    InputCommand command{};
    command.serve = tick == 1;
    command.swing = tick >= 105 && tick <= 237 && (tick - 105) % 33 == 0;
    command.power = .55;
    command.moveX = tick > 260 && tick <= 400 ? 1 : 0;
    return command;
  }, [](const Snapshot&, const Events&) {});
  assert(result.steps == 1);
  return sim.save();
}
} // namespace

int main() {
  engine::Simulation live;
  int returns = 0, flights = 0, plants = 0;
  for (unsigned tick = 1; tick <= 640; ++tick) {
    const auto previous = live.save();
    const auto now = advance(live);
    assert(now.current.tick == tick);
    const auto& c = now.components;
    if (c.stroke[0].age == 2) {
      ++returns;
      assert(c.motion[0].strokeTicks == 55 && !c.motion[0].service);
    }
    engine::Simulation restored;
    assert(restored.restore(previous));
    const auto replay = advance(restored);
    for (int side = 0; side < 2; ++side) {
      const auto& motion = c.motion[side];
      assert(biomech::valid(motion));
      flights += motion.airborne;
      plants += motion.plantTicks > 0;
      assert(pose(motion) == pose(replay.components.motion[side]));
      const auto& a = now.current.players[side];
      const auto& b = replay.current.players[side];
      assert(a.position.x == b.position.x && a.position.z == b.position.z);
      assert(a.paddle.x == b.paddle.x && a.paddle.y == b.paddle.y && a.paddle.z == b.paddle.z);
    }
  }
  std::printf("640 restores, %d returns, %d flight ticks, %d plant ticks\n",
              returns, flights, plants);
  assert(returns == 5 && flights && plants);
}
