// Cross-department integration fixture. Uses the ball solver, locomotion,
// reach and scoring. Racket contact is a timed gate, service starts at the
// server-side bounce, and outgoing velocities are synthetic shot fixtures.
#include "ai/opponent.hpp"
#include "ball/ball.hpp"
#include "biomech/locomotion.hpp"
#include "match/match.hpp"
#include <cassert>
#include <cstdio>
#include <tuple>
using namespace tt;
using namespace tt::ai;
using match::Action;
using match::Player;

struct Counts {
    int points{}, swings{}, contacts{}, longest{}, won{}, ticks{}, stray{};
    auto key() const { return std::make_tuple(points,swings,contacts,longest,won,ticks,stray); }
};

static Counts game(unsigned seed, Skill a, Skill b) {
    match::Match rules({1,Player::A,Player::A,match::Mode::Singles,seed});
    Snapshot s{};
    Counts count{};
    Opponent bots[]{Opponent(seed,a,0), Opponent(seed+91,b,1)};
    biomech::Motion legs[2]{};
    s.players[0].position.z = 1.96;
    s.players[1].position.z = -1.96;
    const auto occupant = [&](int side) {
        return side == 0 ? rules.score().nearEnd : match::other(rules.score().nearEnd);
    };
    bool switchEnds = false;
    const auto apply = [&](Action action, Player actor = Player::None) {
        match::Event e{s.tick,action,actor};
        if (action == Action::Strike) e.toss = {190,true,true,true,true,true,true,true,true};
        auto decision = rules.apply(e);
        assert(decision.accepted());
        switchEnds |= decision.changedEnds;
    };
    while (rules.phase() != match::Phase::Complete) {
        assert(s.tick < 250000);
        s.phase = Phase::ready;
        s.server = rules.score().server == occupant(0) ? 0 : 1;
        for (int k : {0,1}) s.score[k] = rules.score().points.get(occupant(k));
        InputCommand shot{};
        int wait = 0;
        do {
            ++s.tick;
            ++wait;
            for (int k : {0,1}) {
                auto cmd = bots[k].step(s);
                if (k == s.server) shot = cmd;
                biomech::step(legs[k],s.players[k],k,cmd);
            }
            assert(wait <= 250);
        } while (!shot.serve);
        const Player server = occupant(s.server);
        apply(Action::TossBall, server);
        apply(Action::Strike, server);
        apply(Action::TopBounce, server);
        const int direction = s.server ? 1 : -1;
        s.ball = {{0,.781,-direction*1.22},
                  {shot.aimX*1.28,2.50,direction*(4.1+2.4*shot.power)},
                  {direction*shot.spin*45,0,0}};
        s.phase = Phase::rally;
        int remaining = 0;
        int exchanges = 0;
        while (rules.live()) {
            ++s.tick;
            assert(s.tick < 250000);
            const int next = rules.nextHitter() == occupant(0) ? 0 : 1;
            for (int k : {0,1}) {
                const auto c = bots[k].step(s);
                assert(bots[k].rallyLoad() >= 0 && bots[k].rallyLoad() <= 3);
                biomech::step(legs[k],s.players[k],k,c);
                if (!c.swing) continue;
                if (k != next || remaining) { ++count.stray; continue; }
                ++count.swings;
                remaining = 19;
                shot = c;
            }
            Events events{};
            const bool advanced = ball::step(s,events);
            assert(advanced);
            for (int i = 0; i < events.count && rules.live(); ++i) {
                auto e = events.items[i];
                if (e.kind == Kind::table) apply(Action::TopBounce,occupant(e.side));
                if (e.kind == Kind::net) apply(Action::Net);
            }
            if (!rules.live()) break;
            auto p = s.ball.position;
            if (p.y < .05 || std::abs(p.z) > 3) { apply(Action::Out); break; }
            if (!remaining || --remaining) continue;
            // Keep the same timing tolerance around the chosen strike
            // depth. A real moving blade can meet the ball before its
            // pose target. This fixture tests stance reach and timing.
            const double depth = bots[next].contactDepth();
            if (rules.phase() != match::Phase::Playable || std::abs(std::abs(p.z)-depth) > .10 ||
                !biomech::reach(legs[next],s.players[next],next,p).reachable) continue;
            apply(Action::Strike,occupant(next));
            ++count.contacts;
            ++exchanges;
            const double sign = next ? 1 : -1;
            const double speed = 4.45 + 4.6*shot.power;
            const double travel = (.51 + .53*std::abs(shot.aimZ) + std::abs(p.z))*1.16/speed;
            s.ball.velocity = {(.69*shot.aimX-p.x)*1.18/travel,
                               (.78-p.y)/travel + 5.24*travel, sign*speed};
            s.ball.spin = {sign*shot.spin*65,0,0};
        }
        count.longest = std::max(count.longest,exchanges);
        ++count.points;
        ++s.tick;
        s.phase = Phase::point;
        for (auto& bot : bots) {
            bot.step(s);
            assert(bot.rallyLoad() == 0);
        }
        if (switchEnds) {
            for (auto& bot : bots) bot.changeEnds();
            std::swap(bots[0], bots[1]);
            switchEnds = false;
        }
    }
    count.ticks = s.tick;
    count.won = rules.score().games.a;
    return count;
}

static int series(Skill left, Skill right) {
    Counts total{};
    for (unsigned seed = 1; seed <= 20; ++seed) {
        auto a = game(seed*1031,left,right);
        assert(a.key() == game(seed*1031,left,right).key());
        total.points += a.points;
        total.swings += a.swings;
        total.contacts += a.contacts;
        total.longest = std::max(total.longest,a.longest);
        total.won += a.won;
        total.stray += a.stray;
    }
    std::printf("20 games, %d points, %d swings, %d timed reaches, %d max rally, %d wins A, %d stray swings\n",
                total.points,total.swings,total.contacts,total.longest,total.won,total.stray);
    assert(!total.stray && total.points >= 220 && total.contacts > total.points);
    return total.won;
}

int main() {
    const int a = series(Skill::elite,Skill::club);
    const int b = series(Skill::club,Skill::elite);
    const int c = series(Skill::advanced,Skill::advanced);
    assert(a > 14 && b < 6 && c > 0 && c < 20);
}
