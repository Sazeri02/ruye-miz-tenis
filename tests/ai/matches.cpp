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
        assert(accepted);
        for (int i = 0; i < events.count; ++i) {
            const auto& e = events.items[i];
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
