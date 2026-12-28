#pragma once
#include "contracts/studio.hpp"
#include "ai/flight.hpp"

namespace tt::ai {

enum class Skill { club, advanced, elite };
enum class Style { blocker, allround, attacker };
enum class Stroke { none, serve, push, block, loop, smash };

struct Profile {
    int latencyTicks;
    float readError, timingError, aimError, attack, learning, agility;
};
constexpr Profile profile(Skill skill) {
    switch (skill) {
    case Skill::club: return {54, .090f, .032f, .31f, .30f, .14f, .68f};
    case Skill::elite: return {27, .019f, .007f, .07f, .86f, .42f, .98f};
    default: return {39, .045f, .015f, .16f, .61f, .27f, .86f};
    }
}

// One instance per player per match. Copy it together with the snapshot for replay.
// step reads only position samples and public match state, once per fixed tick.
class Opponent {
public:
    explicit Opponent(std::uint32_t seed = 1, Skill skill = Skill::advanced, int side = 1) {
        reset(seed, skill, side);
    }
    void reset(std::uint32_t seed, Skill skill = Skill::advanced, int side = 1);
    // Call once on a rules change of ends, between points.
    void changeEnds();
    InputCommand step(const Snapshot& state);
    // Seeded for the match, independent of skill and court end.
    Style style() const { return gameStyle; }
    Stroke stroke() const { return shot; }
    float rallyLoad() const { return load; }
    float placementBias() const;
    // Intended ground target in world metres for the last return this point.
    float returnLane() const { return laneX; }
    // Unsigned distance from the net at the intended contact, in metres.
    float contactDepth() const { return plannedDepth; }

private:
    void clearPoint();
    void observePlacement(float x);
    float noise();
    void prepareServe(float rivalX, bool pressure);
    void plan(const detail::Intercept&, float gap, float rivalX, bool pressure);
    void planCounter(const detail::Intercept&, float gap, float rivalX, bool pressure);
    void placeCounter(const detail::Intercept&, float rivalX, float width, float bodyChance, bool stretched);
    void move(float dx, float dz);
    std::array<detail::Sighting, 64> delay{};
    detail::Flight flight{};
    InputCommand output{}, servicePlan{};
    Profile ability{};
    std::uint32_t rng{}, lastTick{}, coastTicks{};
    int side{}, readyTicks{}, serveAt{}, lastZone{}, samples{}, recovery{};
    float load{}, learnedX{}, error{}, jitter{}, choice{}, targetError{}, targetX{}, targetZ{};
    float laneX{}, plannedDepth{}, lastSide{}, repetition{}, spread{}, previousX{};
    Stroke shot{};
    Style gameStyle{};
    Phase phase = Phase::match;
    bool active{}, committed{}, sampled{}, served{};
};

} // namespace tt::ai
