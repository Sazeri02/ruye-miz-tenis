#include "../../native/engine/clock.hpp"
#include <initializer_list>
#include <cassert>
#include <cstdio>
#include <limits>

using namespace miz::engine;
using Timeline = Clock<240, 16>;

int main() {
    const auto step = [](std::uint64_t, double) { return true; };
    for (const auto fps : {24, 30, 59, 60, 90, 120, 144, 165, 240, 360}) {
        Timeline clock;
        std::uint64_t time = 0, tick = 0;
        for (int frame = 1; frame <= fps * 600; ++frame) {
            const auto next = 1'000'000'000ULL * frame / fps;
            auto result = clock.advance(next - time, [&](auto id, auto dt) {
                assert(id == ++tick && dt == 1.0/240);
                return true;
            });
            time = next;
            assert(result.dropped == 0);
            assert(tick == time * 240 / 1'000'000'000);
            assert(clock.alpha() >= 0 && clock.alpha() < 1);
        }
        assert(tick == 144'000 && clock.alpha() == 0);
    }
    Timeline clock;
    clock.advance(4'166'666, step);
    assert(clock.state().tick == 0);
    clock.pause(true);
    const auto before = clock.state();
    assert(clock.advance(1'000'000'000, step).steps == 0);
    assert(clock.state() == before);
    assert(!clock.restore({0, 1'000'000'000, false}) && clock.state() == before);
    clock.pause(false);
    assert(clock.advance(1, step).steps == 1);
    auto result = clock.advance(1'000'000'000, step);
    assert(result.steps == 16 && result.dropped == 224 && clock.state().tick == 17);
    result = clock.advance(50'000'000, [](auto id, auto) { return id <= 19; });
    assert(result.steps == 2 && result.dropped == 10 && clock.state().tick == 19);
    constexpr auto max = std::numeric_limits<std::uint64_t>::max();
    assert(clock.restore({max-1, 0, false}));
    result = clock.advance(max, step);
    assert(result.steps == 1 && result.dropped == 4'427'218'577'689ULL);
    assert(clock.state().tick == max);
    std::puts("clock: 10 frame rates x 600 s, pause, restore, stalls, overflow passed");
}
