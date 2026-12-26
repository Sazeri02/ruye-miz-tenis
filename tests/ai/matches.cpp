// Real production engine path. Every movement, stroke and serve goes through
// InputCommand. The engine owns spin, collisions, rules and the far-side CPU.
#include "engine/engine.hpp"
#include "ai/opponent.hpp"
#include <algorithm>
#include <cassert>
#include <cstdio>
#include <string_view>
#include <vector>

using namespace tt;
using namespace tt::ai;

struct Series {
    int points{}, games{}, wins{}, swings{}, returns{}, longest{};
    int fourthAttempts{}, fourthLanded{}, sixStrokes{}, touchedNet{};
    int later{}, laterClean{};
    std::vector<unsigned> gaps;
    unsigned median() {
        std::sort(gaps.begin(),gaps.end());
        return gaps.at(gaps.size()/2);
    }
};

static void play(Series& stats, unsigned seed, Skill skill) {
    Snapshot s{};
    engine::Components world;
    engine::initialize(s,world,seed);
    Opponent pilot(seed*881,skill,0);
    unsigned previous = 0;
    int strokes = 0, last = -1;
    bool awaitingSurface = false;
    bool counted = false, fourth = false, net = false;
    while (s.phase != Phase::match) {
        assert(s.tick < 200000);
        const auto command = pilot.step(s);
        stats.swings += command.swing;
        if (command.swing && strokes == 3 && !fourth) {
            fourth = true;
            ++stats.fourthAttempts;
        }
        Events events{};
        bool accepted = engine::tick(s,world,command,events);
        if (!accepted) {
            std::fprintf(stderr, "Engine rejected tick %u, skill %d, seed %u\n",
                         s.tick + 1, int(skill), seed);
        }
        assert(accepted);
        for (int i = 0; i < events.count; ++i) {
            const auto& e = events.items[i];
            // Track only the first physical surface after each fifth
            // or later stroke. A clip or a dead ball earns no credit.
            if (awaitingSurface && (e.kind == Kind::table || e.kind == Kind::net ||
                    e.kind == Kind::floor || e.kind == Kind::paddle ||
                    e.kind == Kind::point || e.kind == Kind::let)) {
                stats.laterClean += e.kind == Kind::table && e.side != last &&
                                    e.position.y > .76;
                awaitingSurface = false;
            }
            switch (e.kind) {
            case Kind::serve:
                fourth = net = false;
                strokes = 0;
                last = -1;
                break;
            case Kind::paddle:
                // Exclude service and service reception from rally cadence.
                if (++strokes >= 3 && last != e.side) stats.gaps.push_back(s.tick - previous);
                last = e.side;
                if (strokes >= 5) {
                    awaitingSurface = true;
                    ++stats.later;
                }
                previous = s.tick;
                counted = false;
                break;
            case Kind::table:
                if (!counted && strokes > 1 && last == 0 && e.side == 1) {
                    ++stats.returns;
                    if (fourth && strokes == 4) ++stats.fourthLanded;
                    counted = true;
                }
                break;
            case Kind::net: net = true; break;
            case Kind::point:
                stats.sixStrokes += strokes >= 6;
                stats.touchedNet += net;
                ++stats.points;
                stats.longest = std::max(stats.longest,strokes);
                break;
            case Kind::game: ++stats.games; break;
            case Kind::match: stats.wins += e.side == 0; break;
            default: break;
            }
        }
    }
}

int main(int argc, char** argv) {
    // These otherwise ordinary matches previously rejected a tick
    // during an over-table swing. Run even in the short WASM fixture.
    Series regression{};
    for (unsigned seed : {19u,95u,117u,176u}) play(regression,seed,Skill::club);
    for (unsigned seed : {159u,173u}) play(regression,seed,Skill::advanced);
    play(regression,39,Skill::elite);
    assert(regression.games >= 21 && regression.games <= 35);
    std::printf("Contact regressions: 7 completed matches, %d points\n",regression.points);

    // Extended production sweep. Use the same opponent and first-server
    // sequence for every skill. Keep the small replay fixture fast.
    const bool holdout = argc == 2 && std::string_view(argv[1]) == "--holdout";
    const bool league = holdout || (argc == 2 && std::string_view(argv[1]) == "--league");
    const int first = holdout ? 97 : 1;
    const int matches = league ? 96 : 8;
    int wins[3]{};

    for (int i = 0; i < 3; ++i) {
        Series stats{};
        for (int seed = first; seed < first + matches; ++seed) play(stats, unsigned(seed), Skill(i));
        wins[i] = stats.wins;
        const auto median = stats.median();
        std::printf("Level %d: %d/%d wins, %d games, %d points, %d landed returns in %d swings, "
                    "longest %d, %zu rally gaps, median %u ticks\n",
                    i,stats.wins,matches,stats.games,stats.points,stats.returns,stats.swings,
                    stats.longest,stats.gaps.size(),median);
        std::printf("Fourth shots landed %d/%d\n",stats.fourthLanded,stats.fourthAttempts);
        std::printf("Six or more paddle contacts %d/%d, net touched on %d points\n",
                    stats.sixStrokes,stats.points,stats.touchedNet);
        std::printf("Strokes five onward: %d/%d clean first bounces\n",stats.laterClean,stats.later);
        assert(stats.later >= matches * 10 && stats.laterClean * 2 >= stats.later);
        assert(stats.fourthAttempts >= (league ? 600 : 50) && stats.fourthLanded * 5 >= stats.fourthAttempts);
        // A short 25 fps reference sample suggested 0.4 to 0.7 seconds
        // between alternating strokes. This screen uses a wider interval.
        assert(median >= 84 && median <= 180);
        assert(stats.points >= 33*matches && stats.games >= 3*matches && stats.games <= 5*matches);
    }
    if (league) {
        assert(wins[0] < wins[1] && wins[1] < wins[2]);
    }
}
