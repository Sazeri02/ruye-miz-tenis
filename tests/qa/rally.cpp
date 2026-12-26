// Cross-module regression tests. Production code supplies all impulses and scoring.
#include "ball/ball.hpp"
#include "match/studio.hpp"
#include "paddle/paddle.hpp"
#include <cmath>
#include <cstdio>
#include <cstdlib>

namespace {
using namespace tt;
using namespace tt::match;
using A = Action;

void check(bool ok, const char* label) {
    if (!ok) {
        std::fprintf(stderr, "QA failure: %s\n", label);
        std::exit(1);
    }
}

struct Court {
    Match rules;
    Snapshot state{};
    Events events{};
    explicit Court(Player first) : rules(Config{1, first}) {}

    Decision send(A action, Player who = Player::None, int rise = 160) {
        Toss toss{rise, true, true, true, true, true, true, true, true};
        const auto result = rules.apply({state.tick, action, who, toss});
        check(result.accepted(), "unexpected rejection");
        check(publish(rules, result, state, events), "rules publication failed");
        check(state.server == int(rules.score().server), "published server mismatch");
        return result;
    }
    void start() {
        events = {};
        ++state.tick;
        send(A::TossBall, rules.score().server);
    }
};

// Mirror a falling ball and moving front rubber across Z. No hand-coded
// outgoing velocity or fake bounce. Only the toss observations are supplied.
void service(int sign, double speed) {
    const auto server = sign == 1 ? Player::A : Player::B;
    Court court(server);
    court.start();
    auto& state = court.state;
    auto& ball = state.ball;
    ball = {{0, .95, sign * 1.52}, {0, -3.5, 0}, {}};
    PlayerState from{};
    from.paddle = {0, .95, sign * 1.55};
    if (sign == 1) from.rotation = {0, 1, 0, 0};
    auto to = from;
    to.paddle.z -= sign * speed * Dt;
    ++state.tick;
    const auto hit = paddle::sweep(ball, from, to);
    check(hit.hit && hit.time > 0 && hit.time < Dt, "no sub-tick impact");
    const auto stroke = paddle::apply(ball, hit, int(server), state.tick);
    check(stroke.kind == Kind::paddle && stroke.side == int(server), "stroke actor");
    check(stroke.tick == state.tick && ball.velocity.z * sign < 0, "stroke direction");
    court.send(A::Strike, server);
    int bounces = 0;
    double z[2]{};
    for (int step = 0; step < 240 && bounces < 2; ++step) {
        if (step) ++state.tick;
        court.events = {};
        check(ball::step(ball, state.tick, court.events, step ? Dt : Dt - hit.time), "contact overflow");
        check(court.events.count <= 1, "duplicate contact");
        if (!court.events.count) continue;
        const auto impact = court.events.items[0];
        check(impact.kind == Kind::table && impact.tick == state.tick, "unexpected impact");
        check(std::abs(impact.position.y - .78) < 1e-5, "incorrect table contact height");
        check(std::abs(impact.position.z) < 1.37 && ball.velocity.y > 0, "bounce direction");
        const auto side = occupant(court.rules, impact.position.z);
        check(impact.side == int(side), "impact side");
        check(side == (bounces == 0 ? server : other(server)), "wrong service half");
        z[bounces++] = impact.position.z;
        court.send(A::TopBounce, side);
    }
    check(bounces == 2 && court.rules.phase() == match::Phase::Playable, "service incomplete");
    check(court.rules.score().points.total() == 0, "premature point");
    std::printf("server=%d speed=%.2f bounce z=%.5f,%.5f\n", int(server), speed, z[0], z[1]);
}

void deuce(Player first) {
    Court court(first);
    for (int n = 0; n < 24; ++n) {
        const auto expected = ((n < 20 ? n / 2 : n) % 2) ? other(first) : first;
        check(court.rules.score().server == expected, "server rotation");
        court.start();
        court.send(A::Strike, expected);
        court.send(A::TopBounce, expected);
        court.send(A::Net);
        check(court.send(A::TopBounce, other(expected)).call == Call::Let, "net let");
        check(court.events.count == 1 && court.events.items[0].kind == Kind::let, "let event");
        check(court.rules.score().points.total() == unsigned(n) &&
              court.rules.score().server == expected, "let changed score or server");
        court.start();
        const auto winner = n < 22 && n % 2 ? Player::B : Player::A;
        // Faults give the receiver the point. Otherwise simulate an unreturned serve.
        Decision result{};
        if (winner != expected) {
            result = court.send(A::Strike, expected, 159);
            check(result.reason == Reason::TossLow, "low toss");
        } else {
            court.send(A::Strike, expected);
            court.send(A::TopBounce, expected);
            court.send(A::TopBounce, other(expected));
            result = court.send(A::Out);
        }
        const bool last = n == 23;
        check(result.winner == winner && result.matchWon == last && result.gameWon == last,
              "two-point margin");
        check(court.events.count == (last ? 3 : 1), "event count");
        const Kind order[]{Kind::point, Kind::game, Kind::match};
        for (int i = 0; i < court.events.count; ++i) {
            const auto e = court.events.items[i];
            check(e.side == int(winner) && e.kind == order[i] && e.tick == court.state.tick,
                  "event packet");
        }
    }
    check(court.state.score[0] == 13 && court.state.score[1] == 11 &&
          court.state.phase == tt::Phase::match, "terminal score");
    check(!court.rules.apply({++court.state.tick, A::TossBall, first}).accepted(), "post-match input");
}
} // namespace

int main() {
    for (int sign : {1, -1}) {
        for (double speed : {3.5, 3.75, 4.0}) service(sign, speed);
        deuce(sign == 1 ? Player::A : Player::B);
    }
    std::puts("Six physical serves, 48 lets and 48 scored points passed");
}
