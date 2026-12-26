#include "ai/opponent.hpp"
#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>

namespace {
// Optional browser adapter for the second input stream. The native engine
// can instead own tt::ai::Opponent by value and skip this bridge entirely.
tt::ai::Opponent cpu;
tt::InputCommand command;
}

extern "C" {
EMSCRIPTEN_KEEPALIVE void tt_ai_reset(unsigned seed, int skill, int side) {
    cpu.reset(seed, tt::ai::Skill(std::clamp(skill, 0, 2)), side);
    command = {};
}

EMSCRIPTEN_KEEPALIVE void tt_ai_change_ends() {
    cpu.changeEnds();
    command = {};
}

EMSCRIPTEN_KEEPALIVE int tt_ai_step(unsigned tick, int phase, int server, int a, int b,
    double bx, double by, double bz, double x0, double z0, double x1, double z1) {
    tt::Snapshot state{};
    state.tick = tick;
    state.phase = tt::Phase(std::clamp(phase, 0, 4));
    state.server = server;
    state.score[0] = a;
    state.score[1] = b;
    state.ball.position = {bx, by, bz};
    state.players[0].position = {x0, 0, z0};
    state.players[1].position = {x1, 0, z1};
    command = cpu.step(state);
    return command.swing | (command.serve << 1);
}

EMSCRIPTEN_KEEPALIVE double tt_ai_axis(int axis) {
    switch (axis) {
    case 0: return command.moveX;
    case 1: return command.moveZ;
    case 2: return command.aimX;
    case 3: return command.aimZ;
    case 4: return command.power;
    case 5: return command.spin;
    default: return 0;
    }
}
}
#endif
