#include "engine/engine.hpp"

#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
extern "C" EMSCRIPTEN_KEEPALIVE unsigned tt_engine_features() {
    return tt::engine::Features;
}
extern "C" EMSCRIPTEN_KEEPALIVE unsigned tt_engine_state_version() {
    return tt::engine::StateVersion;
}
#endif

namespace tt::engine {

bool tick(Snapshot& state, Components& components, const InputCommand& input,
          Events& events) noexcept {
    auto next = state;
    if (!advance_tick(next, input, events)) return false;
    if (next.phase == Phase::match) {
        state = next;
        return true;
    }
    auto candidate = components;
    candidate.command[0] = sanitize(input);
#ifdef TT_ENGINE_CPU
    candidate.command[1] = sanitize(candidate.cpu.step(next));
#endif
#ifdef TT_ENGINE_MOVEMENT
    for (int side = 0; side < 2; ++side) {
        auto& player = next.players[side];
        const auto start = player.position;
        auto movement = candidate.command[side];
#ifdef TT_ENGINE_MATCH
        // Plant during the scripted service action. Biomechanics still
        // controls deceleration, balance and any residual movement.
        if (side == next.server && (movement.serve ||
            (next.phase == Phase::rally && next.tick - candidate.releaseTick <= 103))) {
            movement.moveX = movement.moveZ = 0;
        }
#endif
        biomech::step(candidate.motion[side], player, side, movement,
                      candidate.split[side]);
        candidate.split[side] = false;
        // Maintain the ready grip relative to the feet until stroke poses
        // are supplied. Never infer an impulse from a movement input.
        player.paddle.x += player.position.x - start.x;
        player.paddle.z += player.position.z - start.z;
        if (next.phase == Phase::ready && side == next.server) {
            next.ball.position.x += player.position.x - start.x;
            next.ball.position.z += player.position.z - start.z;
        }
    }
#endif
    Events emitted{};
#ifdef TT_ENGINE_MATCH
    if (!rally(state, next, candidate, emitted)) return false;
#else
    if (next.phase == Phase::rally && !contacts(state, next, emitted)) return false;
#endif
    if (!valid(next) || !valid_events(emitted, next.tick)) return false;
    for (int i = 0; i < emitted.count; ++i) {
        const auto& event = emitted.items[i];
        if (event.kind == Kind::paddle) candidate.split[1 - event.side] = true;
    }
    events = emitted;
    state = next;
    components = candidate;
    return true;
}

} // namespace tt::engine
