#pragma once
#include <cstdint>

namespace tt {
inline constexpr int Hz = 240;
inline constexpr double Dt = 1.0 / Hz;
struct Vec3 { double x{}, y{}, z{}; };
struct Quat { double x{}, y{}, z{}, w{1}; };
struct InputCommand {
  double moveX{}, moveZ{}, aimX{}, aimZ{}, power{}, spin{};
  bool swing{}, serve{};
};
struct BallState { Vec3 position{}, velocity{}, spin{}; };
struct PlayerState { Vec3 position{}, paddle{}; Quat rotation{}; };
enum class Phase { ready, rally, point, game, match };
struct Snapshot {
  std::uint32_t tick{};
  BallState ball{};
  PlayerState players[2]{};
  int score[2]{}, games[2]{}, server{};
  Phase phase{};
};
enum class Kind { paddle, table, net, floor, serve, point, let, game, match };
struct StudioEvent {
  std::uint32_t tick{};
  Kind kind{};
  int side{};
  Vec3 position{};
  double speed{};
};
struct Events {
  StudioEvent items[16]{};
  int count{};
};
// Engine owns these definitions. Events are cleared by caller every tick.
namespace engine {
  void reset(Snapshot&, std::uint32_t seed);
  void step(Snapshot&, const InputCommand&, Events&);
}
}
