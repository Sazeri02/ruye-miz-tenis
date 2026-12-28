#pragma once

#include "contracts/studio.hpp"
#include "engine/clock.hpp"
#include "engine/history.hpp"
#include "engine/components.hpp"
#include <type_traits>

namespace tt::engine {

inline constexpr std::uint32_t StateVersion = 5;
using FrameClock = Clock<Hz, 16>;

InputCommand sanitize(InputCommand input) noexcept;
bool valid(const Snapshot& state) noexcept;
bool valid_events(const Events&, std::uint32_t tick) noexcept;
bool rally(const Snapshot&, Snapshot&, Components&, Events&) noexcept;
// Transient incoming samples at each paddle hit, keyed by its event slot.
// No change to the public event packet or the persistent checkpoint.
struct PaddleApproach {
    static constexpr auto capacity = std::extent_v<decltype(Events::items)>;
    Vec3 velocity[capacity]{}, centre[capacity]{};
    double seconds[capacity]{}; // from the start of the tick
};
bool contacts(const Snapshot& start, Snapshot& end, Events&,
              PaddleApproach* approach = nullptr) noexcept;
Quat blend_rotation(Quat a, Quat b, double alpha) noexcept;
Snapshot interpolate(const Snapshot& previous, const Snapshot& now, double alpha) noexcept;

// Adapters receive the new absolute tick and a private candidate state.
// Return false to reject the entire tick. Adapters must be deterministic
// functions of these values and must not commit external side effects.
using System = bool (*)(Snapshot&, const InputCommand&, Events&) noexcept;
struct Systems {
    System intent{};
    System pose{};
    System contact{};
    System rules{};

    bool operator==(const Systems& other) const noexcept {
        return intent == other.intent && pose == other.pose &&
               contact == other.contact && rules == other.rules;
    }
};

bool advance_tick(Snapshot&, const InputCommand&, Events&, Systems = {}) noexcept;

void initialize(Snapshot&, Components&, std::uint32_t seed) noexcept;
bool tick(Snapshot&, Components&, const InputCommand&, Events&) noexcept;

struct Checkpoint {
    std::uint32_t version{StateVersion};
    ClockState clock{};
    Snapshot previous{}, current{};
    unsigned features{Features};
    Components components{};
    // Process-local adapter identity only. Never serialize code pointers.
    Systems pipeline{};
};

class Simulation {
    FrameClock clock_;
    Snapshot previous_{}, current_{};
    Components components_;
    Systems systems_;
    bool custom_{};
public:
    explicit Simulation(std::uint32_t seed = 0, Systems systems = {}) noexcept
        : systems_(systems) {
        custom_ = systems.intent || systems.pose || systems.contact || systems.rules;
        initialize(current_, components_, seed);
        previous_ = current_;
    }

    [[nodiscard]] const Snapshot& current() const noexcept { return current_; }
    [[nodiscard]] Checkpoint save() const noexcept {
        return {StateVersion, clock_.state(), previous_, current_, Features, components_, systems_};
    }
    bool restore(const Checkpoint&) noexcept;
    void pause(bool paused) noexcept { clock_.pause(paused); }

    [[nodiscard]] Snapshot sample() const noexcept {
        return interpolate(previous_, current_, clock_.alpha());
    }

    // Fetch one input per simulation tick and drain events before advancing
    // again. No frame-rate-dependent repetition of edge-triggered actions.
    template<class InputAt, class OnTick>
    Advance frame(std::uint64_t ns, InputAt&& input, OnTick&& publish) noexcept {
        return clock_.advance(ns, [&](std::uint64_t tick, double) {
            if (tick > UINT32_MAX) return false;
            Events events{};
            auto candidate = current_;
            const auto command = input(static_cast<std::uint32_t>(tick));
            const bool accepted = custom_ ? advance_tick(candidate, command, events, systems_)
                : engine::tick(candidate, components_, command, events);
            if (!accepted) return false;
            previous_ = current_;
            current_ = candidate;
            publish(static_cast<const Snapshot&>(current_), static_cast<const Events&>(events));
            return true;
        });
    }
};

} // namespace tt::engine
