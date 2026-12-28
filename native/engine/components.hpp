#pragma once

#include "contracts/studio.hpp"
#include <algorithm>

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

#if defined(TT_ENGINE_PADDLE) && __has_include("match/toss.hpp") && __has_include("match/studio.hpp")
#define TT_ENGINE_MATCH 1
#include "match/studio.hpp"
#include "match/toss.hpp"
#include <optional>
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
#ifdef TT_ENGINE_MATCH
    | 16
#endif
    ;

#ifdef TT_ENGINE_MATCH
inline constexpr int swingTicks = 33;
inline constexpr int returnBufferTicks = Hz / 60;

// A setup target for scripted service. Court geometry is unchanged.
inline Vec3 service_stance(int side, Vec3 position, const InputCommand& serve) noexcept {
    const double sign = side ? -1 : 1;
    // For a touch serve, step up to the end line before releasing.
    // The 25 mm setup tolerance still leaves a regulation release.
    const bool touch = sign*serve.aimZ > .54 && serve.power < .40;
    return {sign*.16 + std::clamp(position.x - sign*.16, -.52, .52),
            0, sign*std::clamp(sign*position.z, 1.67, touch ? 1.92 : 2.1)};
}
#endif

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
#ifdef TT_ENGINE_MATCH
    struct Stroke {
        int age{};
        double rise{};
        Vec3 target{};
        InputCommand command{};
    } stroke[2]{};
    // Only the local return selection survives recovery. Footwork stays live.
    struct BufferedReturn {
        std::uint32_t tick;
        double aimX, aimZ, power, spin;
    };
    std::optional<BufferedReturn> pendingReturn{};
    match::Match rules{};
    std::optional<match::TossTracker> toss{};
    std::uint32_t releaseTick{};
    Vec3 release{};
    InputCommand service{};
    bool preparing{};
    Vec3 stance{};
    PlayerState ready{};
    int pauseTicks{};
#endif
    explicit Components(std::uint32_t seed = 0) noexcept {
#ifdef TT_ENGINE_CPU
        cpu.reset(seed);
#else
        (void)seed;
#endif
#ifdef TT_ENGINE_MATCH
        match::Config config{};
        config.seed = seed;
        config.firstServer = seed & 1 ? match::Player::B : match::Player::A;
        rules = match::Match(config);
#endif
    }
};

} // namespace tt::engine
