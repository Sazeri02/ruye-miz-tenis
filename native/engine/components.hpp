#pragma once

#include "contracts/studio.hpp"

#if __has_include("biomech/locomotion.hpp")
#include "biomech/locomotion.hpp"
#define TT_ENGINE_MOVEMENT 1
#endif
#if __has_include("ai/opponent.hpp")
#include "ai/opponent.hpp"
#define TT_ENGINE_CPU 1
#endif

#if __has_include("ball/ball.hpp")
#define TT_ENGINE_BALL 1
#if __has_include("paddle/paddle.hpp")
#define TT_ENGINE_PADDLE 1
#endif
#endif

namespace tt::engine {

inline constexpr unsigned Features = 0
#ifdef TT_ENGINE_MOVEMENT
    | 1
#endif
#ifdef TT_ENGINE_CPU
    | 2
#endif
#ifdef TT_ENGINE_BALL
    | 4
#endif
#ifdef TT_ENGINE_PADDLE
    | 8
#endif
    ;

// All hidden, mutable state for a single world belongs here. It is copied
// by value on rollback. A Snapshot alone is only the public projection.
struct Components {
    InputCommand command[2]{};
    bool split[2]{};
#ifdef TT_ENGINE_MOVEMENT
    biomech::Motion motion[2]{};
#endif
#ifdef TT_ENGINE_CPU
    ai::Opponent cpu;
#endif
    explicit Components(std::uint32_t seed = 0) noexcept {
#ifdef TT_ENGINE_CPU
        cpu.reset(seed);
#else
        (void)seed;
#endif
    }
};

} // namespace tt::engine
