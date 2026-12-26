#include "engine/replay.hpp"
#include <cassert>
#include <cmath>
#include <cstdio>

using namespace tt;
int main() {
    Snapshot state{}, sample{};
    Events emitted{}, review{};
    engine::reset(state, 0);
    assert(engine::review(0, 1, sample, review));
    assert(sample.tick == 0 && review.count == 0);
    for (unsigned id = 1; id <= 4097; ++id) {
        InputCommand command{};
        command.moveX = id % 180 < 90 ? .7 : -.7;
        command.serve = id == 1;
        command.power = .55;
        engine::step(state, command, emitted);
        assert(state.tick == id);
        if (id % 31 == 0 || emitted.count) {
            assert(engine::review(id, 1, sample, review));
            assert(sample.tick == id && sample.ball.position.y == state.ball.position.y);
            assert(sample.players[0].position.x == state.players[0].position.x);
            assert(review.count == emitted.count);
            for (int i = 0; i < review.count; ++i)
                assert(review.items[i].kind == emitted.items[i].kind);
        }
    }
    const auto oldest = state.tick - Hz*8;
    assert(engine::review(oldest, .5, sample, review) && sample.tick == oldest);
    assert(!engine::review(oldest - 1, 1, sample, review) && sample.tick == oldest);
    assert(!engine::review(state.tick + 1, 1, sample, review));
    assert(!engine::review(state.tick, NAN, sample, review));
    engine::reset(state, 1);
    assert(!engine::review(oldest, 1, sample, review));
    assert(engine::review(0, 1, sample, review) && sample.server == 1);
    std::printf("review: 4097 ticks, ring wrap, oldest boundary, reset. Storage %zu bytes\n",
                sizeof(engine::Replay<>));
}
