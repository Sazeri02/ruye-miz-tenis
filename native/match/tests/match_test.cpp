#include "match/service_review.hpp"
#include "match/return_review.hpp"
#include "match/report.hpp"
#include "match/practice.hpp"
#include "match/review.hpp"
#include "match/umpire.hpp"
#include "match/toss.hpp"
#include "match/studio.hpp"
#include <initializer_list>
#include <cstdio>
#include <cstdlib>

using namespace tt::match;
using A = Action;
constexpr auto left = Player::A, right = Player::B;
constexpr Toss legal{160, true, true, true, true, true, true, true, true};
static int checks = 0;
#define CHECK(test) do { ++checks; if (!(test)) { \
    std::fprintf(stderr, "line %d failed: %s\n", __LINE__, #test); std::abort(); } } while (0)

struct Fixture {
    Match rules;
    Tick tick = 0;
    explicit Fixture(Config config = {}) : rules(config) {}
    Player server() const { return rules.score().server; }
    Decision send(A action, Player player = Player::None, Toss toss = {}) {
        return rules.apply({++tick, action, player, toss});
    }
    Decision serve(Toss toss = legal) {
        CHECK(send(A::TossBall, server()).call == Call::Continue);
        return send(A::Strike, server(), toss);
    }
    Decision land(bool net = false) {
        CHECK(serve().call == Call::Continue);
        CHECK(send(A::TopBounce, server()).call == Call::Continue);
        if (net) CHECK(send(A::Net).call == Call::Continue);
        return send(A::TopBounce, other(server()));
    }
    Decision point(Player winner) {
        CHECK(land().call == Call::Continue);
        if (winner != server()) {
            CHECK(send(A::Strike, winner).call == Call::Continue);
            CHECK(send(A::TopBounce, server()).call == Call::Continue);
        }
        auto result = send(A::Out);
        CHECK(result.call == Call::Point && result.winner == winner);
        return result;
    }
};

void service() {
    Fixture f;
    CHECK(!f.send(A::Out).accepted());
    CHECK(f.send(A::TossBall, right).reason == Reason::WrongServer);
    CHECK(f.rules.score().points.total() == 0);
    CHECK(f.send(A::TossBall, left).accepted());
    CHECK(f.send(A::Out).reason == Reason::MissedToss);
    auto low = legal;
    low.riseMm = 159;
    CHECK(f.serve(low).reason == Reason::TossLow);
    CHECK(f.server() == right && f.rules.score().points.b == 2);
    auto doubtful = legal;
    doubtful.doubtful = true;
    CHECK(f.serve(doubtful).call == Call::Warning);
    CHECK(f.serve(doubtful).winner == left);
    CHECK(f.serve().accepted());
    CHECK(f.send(A::TopBounce, left).reason == Reason::BadServe);
    CHECK(f.server() == left);
    CHECK(f.serve(doubtful).call == Call::Warning);
    CHECK(f.serve().accepted());
    CHECK(f.send(A::ReceiverUnready, right).call == Call::Let);
    CHECK(f.serve().accepted());
    CHECK(f.send(A::TopBounce, left).accepted());
    CHECK(f.send(A::Net).accepted());
    CHECK(f.send(A::Out).winner == right);
    CHECK(f.land(true).call == Call::Let);
    CHECK(f.server() == left);
    CHECK(f.serve().accepted());
    CHECK(f.send(A::TopBounce, left).accepted());
    CHECK(f.send(A::Net).accepted());
    CHECK(f.send(A::Obstruction, right).call == Call::Let);
    CHECK(f.rules.score().points.total() == 5);

    for (auto field : {&Toss::openStationaryPalm, &Toss::nearVertical, &Toss::spinFree,
                       &Toss::behindEnd, &Toss::aboveSurface, &Toss::visible,
                       &Toss::freeArmClear, &Toss::falling}) {
        Fixture test;
        auto illegal = legal;
        illegal.*field = false;
        CHECK(test.serve(illegal).winner == right);
    }
}

void rally() {
    Fixture f({3, right, left, Mode::Singles, 42});
    CHECK(f.land().call == Call::Continue);
    CHECK(!f.send(A::Strike, right).accepted());
    CHECK(f.send(A::Strike, left).accepted());
    CHECK(!f.send(A::Strike, left).accepted());
    CHECK(!f.rules.apply({1, A::Out}).accepted());
    CHECK(f.send(A::Net).accepted());
    CHECK(f.send(A::TopBounce, right).call == Call::Continue);
    CHECK(f.send(A::TopBounce, left).winner == left);
    auto replay = f.rules.lastRally();
    CHECK(replay.seed == 42 && replay.begin == 1 && replay.end == f.tick);
    CHECK(replay.before.points.a == 0 && replay.after.points.a == 1);
    CHECK(replay.nets == 1 && replay.strokes == 2 && replay.returns == 1);
    CHECK(!f.send(A::Out).accepted());
    CHECK(f.land().accepted());
    CHECK(f.send(A::Strike, left).accepted());
    CHECK(f.send(A::TopBounce, left).winner == right);
    CHECK(f.land().accepted());
    CHECK(f.send(A::Interrupt).call == Call::Let);
    CHECK(f.rules.lastRally().id == 3);
    for (auto fault : {A::FreeHandOnTop, A::PlayerNet, A::TableMoved, A::IllegalBlade}) {
        CHECK(f.land().accepted());
        CHECK(f.send(fault, left).winner == right);
    }
    CHECK(f.serve().accepted());
    const auto winner = f.server();
    CHECK(f.send(A::Obstruction, other(winner)).winner == winner);
    CHECK(f.serve().accepted());
    CHECK(f.send(A::ThroughNet).reason == Reason::ThroughNet);
    CHECK(f.serve().accepted());
    CHECK(f.send(A::DeliberateDouble, f.server()).reason == Reason::DoubleHit);
}

void matchPlay() {
    Fixture f({3});
    for (int game = 0; game < 2; ++game) {
        Player first = game == 0 ? left : right;
        CHECK(f.server() == first && f.rules.score().nearEnd == first);
        for (int i = 0; i < 11; ++i) {
            CHECK(f.server() == ((i / 2) % 2 ? other(first) : first));
            auto result = f.point(first);
            CHECK(result.gameWon == (i == 10) && !result.matchWon && !result.changedEnds);
        }
        CHECK(f.rules.phase() == Phase::BetweenGames);
        CHECK(!f.send(A::TossBall, first).accepted());
        CHECK(f.send(A::NextGame).changedEnds);
        CHECK(f.rules.score().points.total() == 0);
    }
    for (int i = 0; i < 10; ++i) {
        CHECK(f.point(right).changedEnds == (i == 4));
        CHECK(!f.point(left).changedEnds);
    }
    CHECK(f.rules.score().nearEnd == right && f.rules.score().deuce());
    for (int i = 0; i < 100; ++i) {
        CHECK(f.server() == left);
        CHECK(!f.point(left).gameWon && f.server() == right);
        CHECK(f.land(true).call == Call::Let && f.server() == right);
        CHECK(!f.point(right).gameWon);
    }
    CHECK(!f.point(right).matchWon);
    CHECK(f.point(right).matchWon);
    CHECK(f.rules.score().points.b == 112 && f.rules.score().games.b == 2);
    CHECK(f.rules.phase() == Phase::Complete);
    CHECK(!f.send(A::NextGame).accepted());
    CHECK(!f.send(A::TossBall, right).accepted());
    Fixture invalid({2});
    CHECK(!invalid.send(A::TossBall, left).accepted());
}

void practice() {
    Fixture serves({1, right, left, Mode::ServePractice});
    for (int i = 0; i < 15; ++i) CHECK(serves.land().reason == Reason::ServeLanded);
    CHECK(serves.rules.score().points.total() == 0 && serves.server() == right);
    Fixture rallies({1, left, left, Mode::RallyPractice});
    CHECK(!rallies.send(A::TossBall, left).accepted());
    CHECK(rallies.send(A::Feed, left).accepted());
    CHECK(rallies.send(A::TopBounce, right).accepted());
    CHECK(rallies.rules.currentRally().returns == 0);
    CHECK(rallies.send(A::Strike, right).accepted());
    CHECK(rallies.send(A::Out).call == Call::Drill);
    CHECK(rallies.rules.score().points.total() == 0);
    CHECK(rallies.rules.lastRally().winner == left);
    for (auto miss : {A::ThroughNet, A::TopBounce, A::Out}) {
        CHECK(rallies.send(A::Feed, left).accepted());
        auto retry = rallies.send(miss, left);
        CHECK(retry.rallyEnded() && retry.call == Call::RetryFeed);
        CHECK(retry.reason == Reason::BadFeed && retry.winner == Player::None);
        CHECK(completed(rallies.rules.lastRally()));
        tt::Snapshot snapshot{};
        tt::Events events{};
        CHECK(publish(rallies.rules, retry, snapshot, events));
        CHECK(snapshot.phase == tt::Phase::ready && events.count == 0);
    }
}

void integration() {
    Fixture f({1});
    tt::Snapshot snapshot{};
    tt::Events events{};
    snapshot.ball.position.z = 1.2;
    for (int i = 0; i < 11; ++i) {
        events.count = 0;
        auto serve = f.land(i == 0);
        snapshot.tick = static_cast<unsigned>(f.tick);
        CHECK(publish(f.rules, serve, snapshot, events));
        if (i == 0) {
            CHECK(events.items[0].kind == tt::Kind::let && events.count == 1);
            CHECK(snapshot.phase == tt::Phase::point);
            CHECK(snapshot.score[0] == 0 && snapshot.score[1] == 0);
            CHECK(f.land().call == Call::Continue);
        } else CHECK(snapshot.phase == tt::Phase::rally);
        if (f.server() == right) {
            CHECK(f.send(A::Strike, left).accepted());
            CHECK(f.send(A::TopBounce, right).accepted());
        }
        auto result = f.send(A::Out);
        snapshot.tick = static_cast<unsigned>(f.tick);
        if (i == 10) {
            events.count = 14;
            CHECK(!publish(f.rules, result, snapshot, events));
            CHECK(events.count == 14 && snapshot.games[0] == 1);
            events.count = 0;
        }
        CHECK(publish(f.rules, result, snapshot, events));
        CHECK(snapshot.score[0] == i + 1 && snapshot.score[1] == 0);
        CHECK(occupant(f.rules, 0.2) == (i < 4 ? left : right));
    }
    CHECK(events.count == 3 && snapshot.phase == tt::Phase::match);
    CHECK(events.items[0].kind == tt::Kind::point && events.items[1].kind == tt::Kind::game);
    CHECK(events.items[2].kind == tt::Kind::match && events.items[2].side == 0);
    CHECK(events.items[2].tick == snapshot.tick && events.items[2].position.z == 1.2);
    const auto& last = f.rules.lastRally();
    CHECK(rulingMatches(last, snapshot, events));
    RecentRallies<1> archive;
    CHECK(archive.record(last));
    unsigned reads = 0;
    auto read = [&](unsigned tick, tt::Snapshot& state, tt::Events& out) {
        ++reads;
        CHECK(tick == last.end);
        state = snapshot;
        out = events;
        return true;
    };
    CHECK(!archive.selectVerified(0, last.end + 1, last.end + 4, read));
    CHECK(!archive.selectVerified(1, 0, last.end, read) && reads == 0);
    CHECK(archive.selectVerified(0, 0, last.end, read) && reads == 1);
    ++snapshot.score[1];
    CHECK(!archive.selectVerified(0, 0, last.end, read) && reads == 2);
    --snapshot.score[1];
    auto reset = [&](unsigned tick, tt::Snapshot& state, tt::Events& out) {
        archive.clear();
        return read(tick, state, out);
    };
    CHECK(!archive.selectVerified(0, 0, last.end, reset));
    auto corrupt = events;
    corrupt.items[2].side = 1;
    CHECK(!rulingMatches(last, snapshot, corrupt));
    corrupt = events;
    std::swap(corrupt.items[0], corrupt.items[1]);
    CHECK(!rulingMatches(last, snapshot, corrupt));
    corrupt = events;
    corrupt.count = 2;
    CHECK(!rulingMatches(last, snapshot, corrupt));
    for (int i = 0; i < events.count; ++i) {
        corrupt = events;
        corrupt.items[i].position.x += .01;
        CHECK(!rulingMatches(last, snapshot, corrupt));
        corrupt = events;
        corrupt.items[i].speed = NAN;
        CHECK(!rulingMatches(last, snapshot, corrupt));
    }
}

void expedite() {
    Fixture f({3});
    CHECK(f.land().accepted());
    constexpr Tick limit = 600 * tt::Hz;
    auto time = [&](Tick ticks) {
        return f.rules.apply({++f.tick, A::GameClock, Player::None, {}, ticks});
    };
    CHECK(!time(limit - 1).expediteStarted);
    CHECK(!time(23).accepted());
    const auto start = time(limit);
    CHECK(start.expediteStarted && start.call == Call::Let && f.server() == left);
    CHECK(f.rules.score().expedite && !f.send(A::RequestExpedite).accepted());
    auto expediteReplay = f.rules.lastRally();
    CHECK(archivedCue(expediteReplay) && archivedCue(expediteReplay)->raiseHand);
    expediteReplay.after.expedite = false;
    CHECK(!archivedCue(expediteReplay));
    CHECK(f.land().accepted());
    for (int i = 1; i <= 13; ++i) {
        CHECK(f.send(A::Strike, right).call == Call::Continue);
        CHECK(f.send(A::Net).call == Call::Continue);
        auto result = f.send(A::TopBounce, left);
        if (i < 13) {
            CHECK(result.call == Call::Continue);
            CHECK(f.send(A::Strike, left).call == Call::Continue);
            CHECK(f.send(A::TopBounce, right).call == Call::Continue);
        } else {
            CHECK(result.reason == Reason::ReturnLimit && result.winner == right);
            CHECK(f.rules.lastRally().returns == 25);
            CHECK(f.rules.lastRally().receiverReturns == 13);
            CHECK(archivedCue(f.rules.lastRally())->signalServer == right);
        }
    }
    CHECK(f.server() == right);
    CHECK(f.land().accepted());
    CHECK(f.send(A::Strike, left).accepted());
    CHECK(f.send(A::Out).winner == right);
    CHECK(f.server() == left);
    for (int i = 0; i < 9; ++i) f.point(right);
    CHECK(f.send(A::NextGame).accepted());
    CHECK(f.rules.score().expedite && f.server() == right);
    f.point(left);
    CHECK(f.server() == left);

    Fixture between;
    between.point(right);
    CHECK(between.server() == left);
    CHECK(between.send(A::RequestExpedite).expediteStarted);
    CHECK(between.server() == right);
    Fixture late;
    for (int i = 0; i < 9; ++i) {
        late.point(right);
        late.point(left);
    }
    CHECK(!late.send(A::RequestExpedite).accepted());
    CHECK(!late.rules.apply({++late.tick, A::GameClock, Player::None, {}, limit}).expediteStarted);
    CHECK(!late.rules.score().expedite);
    Fixture early;
    for (int i = 0; i < 17; ++i) early.point(i % 2 ? right : left);
    CHECK(early.send(A::RequestExpedite).expediteStarted);
    CHECK(early.server() == right);
}

void tossTracking() {
    constexpr Release release{true, true, true, true};
    for (auto end : {left, right}) {
        for (int hundredthMm = 15995; hundredthMm <= 16005; ++hundredthMm) {
            Fixture f({3, left, end});
            tt::BallState ball{};
            const double v = std::sqrt(2 * 9.81 * hundredthMm / 100000);
            ball.position = {0.15, 0.92, end == left ? 1.5 : -1.5};
            ball.velocity.y = v;
            TossTracker tracker(f.rules.score(), 0, ball, release);
            for (Tick i = 1; i <= 70; ++i) {
                const auto t = i * tt::Dt;
                ball.position.y = 0.92 + v * t - 0.5 * 9.81 * t * t;
                ball.velocity.y = v - 9.81 * t;
                CHECK(tracker.sample(i, ball, true, true));
            }
            Toss facts{};
            CHECK(tracker.read(facts));
            CHECK(facts.riseMm == hundredthMm / 100);
            auto decision = f.serve(facts);
            CHECK(hundredthMm < 16000 ? decision.reason == Reason::TossLow
                                      : decision.call == Call::Continue);
        }
    }
    tt::BallState ball{{0, 1, 1.45}, {0, 2, 0}};
    TossTracker tracker({}, 0, ball, release);
    Toss facts{};
    CHECK(tracker.read(facts) && !facts.falling);
    ball.position = {0, 0.77, 1.38};
    CHECK(tracker.sample(1, ball, false, false));
    ball.position = {0, 1.25, 1.5};
    ball.velocity.y = -1;
    CHECK(tracker.sample(2, ball, true, true) && tracker.read(facts));
    CHECK(!facts.visible && !facts.behindEnd && !facts.aboveSurface && !facts.freeArmClear);
    CHECK(!tracker.sample(4, ball, true, true) && !tracker.read(facts));
    ball.velocity.y = 2;
    TossTracker broken({}, 3, ball, release);
    ball.position.y = NAN;
    CHECK(!broken.sample(4, ball, true, true) && !broken.read(facts));

    // Contact halfway through the interval that contains the apex.
    // Treating this as a full tick promotes the 159.999 mm toss.
    for (double rise : {.159999, .160}) {
        const auto speed = std::sqrt(2 * 9.81 * rise);
        tt::BallState sample{{0, 1, 1.45}, {0, speed, 0}};
        TossTracker tracker({}, 0, sample, release);
        for (Tick i = 1; i <= 44; ++i) {
            const double interval = i == 44 ? tt::Dt / 2 : tt::Dt;
            const double t = (i - 1) * tt::Dt + interval;
            sample.position.y = 1 + speed * t - .5 * 9.81 * t * t;
            sample.velocity.y = speed - 9.81 * t;
            CHECK(tracker.sample(i, sample, true, true, interval));
        }
        CHECK(tracker.read(facts) && facts.falling);
        CHECK(facts.riseMm == (rise < .160 ? 159 : 160));
    }
    ball = {{0, 1, 1.45}, {0, 2, 0}};
    for (double duration : {-tt::Dt, tt::Dt * 2, double(NAN)}) {
        TossTracker invalid({}, 0, ball, release);
        CHECK(!invalid.sample(1, ball, true, true, duration) && !invalid.read(facts));
    }
}

void contactBatch() {
    Match rules({1});
    tt::Snapshot state{};
    tt::Events events{};
    using K = tt::Kind;
    auto add = [&](K kind, int side, double y = 0.78) {
        events.items[events.count++] = {state.tick, kind, side, {0, y, side ? -0.5 : 0.5}, 1};
    };
    for (int point = 0; point < 11; ++point) {
        ++state.tick;
        events = tt::Events{};
        const int server = state.server;
        const int end = rules.score().nearEnd == left ? 0 : 1;
        add(K::serve, server);
        add(K::paddle, server);
        CHECK(consumeContacts(rules, state, events).status == Status::MissingToss);
        CHECK(rules.phase() == Phase::Ready && events.count == 2);
        add(K::table, end ^ server);
        add(K::table, end ^ server ^ 1);
        if (server) {
            add(K::paddle, 0);
            add(K::table, end ^ 1);
        }
        add(K::floor, 0);
        const int input = events.count;
        while (events.count < 16) add(K::floor, 0);
        CHECK(consumeContacts(rules, state, events, &legal).status == Status::Overflow);
        CHECK(rules.score().points.a == unsigned(point) && rules.phase() == Phase::Ready);
        CHECK(state.score[0] == point && events.count == 16);
        CHECK(rules.lastRally().id == unsigned(point));
        events.count = input + 1;
        auto result = consumeContacts(rules, state, events, &legal);
        CHECK(result.ok() && result.last.winner == left);
        CHECK(events.count == input + (point == 10 ? 4 : 2));
        CHECK(state.score[0] == point + 1 && rules.lastRally().id == unsigned(point + 1));
    }
    CHECK(state.phase == tt::Phase::match && state.games[0] == 1);

    Match fresh;
    state = tt::Snapshot{};
    events = tt::Events{};
    add(K::serve, 0);
    add(K::paddle, 0);
    add(K::table, 0, 0.76);
    events.items[1].tick = 1;
    CHECK(consumeContacts(fresh, state, events, &legal).status == Status::BadContact);
    events.items[1].tick = 0;
    CHECK(consumeContacts(fresh, state, events, &legal).last.winner == right);
    CHECK(state.score[1] == 1);
    events.count = 1;
    events.items[0].kind = K::paddle;
    CHECK(consumeContacts(fresh, state, events).status == Status::InvalidSequence);
    CHECK(!fresh.live() && state.score[1] == 1);
}

void compareCue(const Match& match, const Cue& live) {
    const auto saved = archivedCue(match.lastRally());
    CHECK(saved && saved->first == live.first);
    CHECK(saved->firstPoints == live.firstPoints && saved->secondPoints == live.secondPoints);
    CHECK(saved->gamePoint == live.gamePoint && saved->matchPoint == live.matchPoint);
    CHECK(saved->levelAtDeuce == live.levelAtDeuce && saved->raiseHand == live.raiseHand);
    CHECK(saved->signalServer == live.signalServer && saved->towelBreak == live.towelBreak);
}

void calls() {
    unsigned count = 0, points = 0, changes = 0, gamePoints = 0, matchPoints = 0;
    unsigned deuce = 0, towel = 0;
    std::uint32_t seed = 1234567;
    auto coin = [&]() {
        seed = seed * 1664525u + 1013904223u;
        return (seed >> 31) ? left : right;
    };
    for (unsigned best : {1u, 3u, 5u, 7u}) {
        for (int repeat = 0; repeat < 256; ++repeat) {
            const auto first = coin();
            auto near = coin();
            Fixture f({best, first, near});
            Report<> report(f.rules);
            unsigned gp[2]{}, mp[2]{}, saved[2]{}, survived[2]{};
            unsigned games[2]{};
            for (unsigned game = 0; game < best; ++game) {
                const auto opener = game % 2 ? other(first) : first;
                const auto opening = cue(f.rules, {Call::GameStarted});
                CHECK(opening.first == opener && opening.signalServer == opener);
                CHECK(!opening.towelBreak);
                unsigned score[2]{};
                bool switched = false;
                for (unsigned i = 0; ; ++i) {
                    const auto before = f.server();
                    CHECK(before == ((i < 20 ? i / 2 : i) % 2 ? other(opener) : opener));
                    if (i % 9 == 0) {
                        const auto let = f.land(true);
                        CHECK(report.record(f.rules));
                        const auto replay = cue(f.rules, let);
                        compareCue(f.rules, replay);
                        CHECK(replay.raiseHand && !replay.towelBreak && replay.first == before);
                    }
                    const auto winner = coin();
                    const int w = int(winner), l = 1 - w;
                    for (int p = 0; p < 2; ++p) {
                        if (score[p] + 1 < 11 || score[p] + 1 < score[1-p] + 2) continue;
                        ++gp[p];
                        if (w != p) ++saved[w];
                        if ((games[p] + 1)*2 > best) {
                            ++mp[p];
                            if (w != p) ++survived[w];
                        }
                    }
                    ++score[w];
                    ++points;
                    const auto result = f.point(winner);
                    CHECK(report.record(f.rules));
                    const auto& t = report.totals();
                    for (int p = 0; p < 2; ++p) {
                        CHECK(t.gamePoints.chances.get(Player(p)) == gp[p]);
                        CHECK(t.matchPoints.chances.get(Player(p)) == mp[p]);
                        CHECK(t.gamePoints.saved.get(Player(p)) == saved[p]);
                        CHECK(t.matchPoints.saved.get(Player(p)) == survived[p]);
                        CHECK(t.gamePoints.converted.get(Player(p)) == games[p] + (result.gameWon && p == w));
                        CHECK(t.matchPoints.converted.get(Player(p)) == (result.matchWon && p == w));
                    }
                    const auto call = cue(f.rules, result);
                    compareCue(f.rules, call);
                    if (game + 1 == best && !switched && score[w] == 5) {
                        near = other(near);
                        switched = true;
                        CHECK(result.changedEnds);
                    } else CHECK(!result.changedEnds);
                    CHECK(f.rules.score().nearEnd == near);
                    if (score[w] >= 11 && score[w] >= score[l] + 2) {
                        ++games[w];
                        CHECK(result.gameWon && result.matchWon == (games[w] * 2 > best));
                        CHECK(call.first == winner && call.firstPoints == score[w]);
                        CHECK(call.secondPoints == score[l] && call.gamePoint == Player::None);
                        CHECK(call.signalServer == Player::None && !call.towelBreak);
                        break;
                    }
                    CHECK(!result.gameWon && call.first == f.server());
                    CHECK(call.firstPoints == score[int(f.server())]);
                    CHECK(call.secondPoints == score[1 - int(f.server())]);
                    CHECK(call.signalServer == (f.server() == before ? Player::None : f.server()));
                    CHECK(call.towelBreak == (result.changedEnds || (i + 1) % 6 == 0));
                    CHECK(call.levelAtDeuce == (i >= 19 && score[0] == score[1]));
                    for (int p = 0; p < 2; ++p) {
                        bool couldWin = score[p] + 1 >= 11 && score[p] + 1 >= score[1-p] + 2;
                        CHECK((call.gamePoint == Player(p)) == couldWin);
                        CHECK((call.matchPoint == Player(p)) == (couldWin && (games[p]+1)*2 > best));
                    }
                    changes += call.signalServer != Player::None;
                    gamePoints += call.gamePoint != Player::None;
                    matchPoints += call.matchPoint != Player::None;
                    deuce += call.levelAtDeuce;
                    towel += call.towelBreak;
                }
                if (games[0]*2 > best || games[1]*2 > best) break;
                near = other(near);
                CHECK(f.send(A::NextGame).accepted());
            }
            CHECK(f.rules.phase() == Phase::Complete);
            ++count;
        }
    }
    std::printf("%u matches, %u points, %u service changes, %u game points, "
                "%u match points, %u deuce calls, %u towel breaks\n",
                count, points, changes, gamePoints, matchPoints, deuce, towel);
}

void volleys() {
    for (auto end : {left, right}) {
        for (auto initial : {left, right}) {
            for (bool net : {false, true}) {
                for (bool beyond : {false, true}) {
                    Fixture f({3, initial, end});
                    CHECK(f.serve().accepted());
                    CHECK(f.send(A::TopBounce, initial).accepted());
                    if (net) CHECK(f.send(A::Net).accepted());
                    tt::Snapshot state{};
                    state.tick = ++f.tick;
                    tt::Events events{};
                    const auto receiver = other(initial);
                    const double sign = receiver == end ? 1 : -1;
                    const auto z = sign * (beyond ? 1.45 : 0.97);
                    events.items[events.count++] = {state.tick, tt::Kind::paddle,
                        int(receiver), {0, 1.0, z}, 4.5};
                    auto result = consumeContacts(f.rules, state, events);
                    CHECK(result.ok());
                    if (beyond) {
                        CHECK(result.last.reason == Reason::BadServe && result.last.winner == receiver);
                    } else if (net) {
                        CHECK(result.last.reason == Reason::NetServe && result.last.call == Call::Let);
                    } else {
                        CHECK(result.last.reason == Reason::Obstruction && result.last.winner == initial);
                    }
                }
            }
        }
    }
    Fixture f;
    CHECK(f.land().accepted());
    CHECK(f.send(A::Strike, right).accepted());
    tt::Snapshot state{};
    state.tick = ++f.tick;
    tt::Events events{};
    events.items[events.count++] = {state.tick, tt::Kind::paddle, 0, {1, 1.0, 0.8}, 5};
    CHECK(consumeContacts(f.rules, state, events).status == Status::NeedsTrajectory);
    CHECK(f.rules.phase() == Phase::ReturnFlight);
    auto missed = f.rules;
    auto copy = events;
    auto out = consumeContacts(missed, state, copy, nullptr, Flight::AwayFromSurface);
    CHECK(out.ok() && out.last.winner == left && out.last.reason == Reason::BadReturn);
    auto obstruction = consumeContacts(f.rules, state, events, nullptr, Flight::TowardsSurface);
    CHECK(obstruction.ok() && obstruction.last.winner == right);
    CHECK(obstruction.last.reason == Reason::Obstruction);
}

void replayTiming() {
    Fixture f({1, right, left, Mode::Singles, 27});
    for (int i = 0; i < 10; ++i) {
        f.point(left);
        f.point(right);
    }
    CHECK(f.rules.score().deuce());
    CHECK(f.send(A::TossBall, right).accepted());
    const auto restore = f;
    const auto start = f.tick;
    auto run = [](Fixture& subject) {
        subject.tick += 94;
        CHECK(subject.send(A::Strike, right, legal).accepted());
        subject.tick += 28;
        CHECK(subject.send(A::TopBounce, right).accepted());
        subject.tick += 121;
        CHECK(subject.send(A::TopBounce, left).accepted());
        subject.tick += 40;
        CHECK(subject.send(A::Strike, left).accepted());
        CHECK(subject.send(A::Net).accepted());
        CHECK(subject.send(A::TopBounce, right).accepted());
        CHECK(subject.send(A::Out).winner == left);
        return subject.rules.lastRally();
    };
    const auto one = run(f);
    auto resumed = restore;
    const auto two = run(resumed);
    for (auto& replay : {one, two}) {
        CHECK(replay.id == 21 && replay.seed == 27 && replay.begin == start);
        CHECK(replay.serviceStrike == start + 95 && replay.serverBounce == start + 124);
        CHECK(replay.receiverBounce == start + 246 && replay.lastStrike == start + 287);
        CHECK(replay.end == start + 290 && replay.strokeToss.riseMm == 160);
        CHECK(replay.before.deuce() && replay.after.points.a == 11 && replay.after.points.b == 10);
        CHECK(replay.nets == 1 && replay.strokes == 2 && replay.returns == 1);
    }
    CHECK(f.point(left).matchWon && resumed.point(left).matchWon);
    CHECK(f.rules.lastRally().matchWon && f.rules.lastRally().gameWon);
    CHECK(f.rules.lastRally().id == resumed.rules.lastRally().id);
    Fixture miss;
    CHECK(miss.send(A::TossBall, left).accepted());
    CHECK(miss.send(A::Out).accepted());
    CHECK(!miss.rules.lastRally().serviceStrike && !miss.rules.lastRally().receiverBounce);
    Match zero;
    CHECK(zero.apply({0, A::TossBall, left}).accepted());
    CHECK(zero.apply({0, A::Strike, left, legal}).accepted());
    CHECK(zero.currentRally().serviceStrike.has_value() && zero.currentRally().serviceStrike == 0);
}

void playerView() {
    Fixture f({3});
    for (int i = 0; i < 11; ++i) f.point(right);
    CHECK(f.send(A::NextGame).changedEnds);
    CHECK(f.server() == right && f.rules.score().nearEnd == right);

    const tt::BallState launch{{-.2, 1, -1.54}, {.1, 2.2, 0}, {2, 3, 4}};
    const auto venue = courtBall(f.rules, launch, View::FollowA);
    CHECK(venue.position.z == 1.54 && venue.position.x == 0.2);
    CHECK(venue.velocity.x == -.1 && venue.velocity.y == 2.2);
    CHECK(venue.spin.x == -2 && venue.spin.y == 3 && venue.spin.z == -4);
    CHECK(courtBall(f.rules, venue, View::FollowA).position.z == launch.position.z);
    TossTracker tracker(f.rules.score(), 1, venue, {true, true, true, true});
    Toss observed{};
    CHECK(tracker.read(observed) && observed.behindEnd);

    for (auto view : {View::FixedCourt, View::FollowA}) {
        auto candidate = f.rules;
        tt::Snapshot state{};
        state.tick = f.tick + 1;
        tt::Events events{};
        const auto z = view == View::FollowA ? -0.5 : 0.5;
        auto add = [&](tt::Kind kind, int side, double depth) {
            events.items[events.count++] = {state.tick, kind, side, {0, 0.78, depth}, 3};
        };
        add(tt::Kind::serve, 1, z);
        add(tt::Kind::paddle, 1, z);
        add(tt::Kind::table, 1, z);
        add(tt::Kind::table, 0, -z);
        add(tt::Kind::floor, 0, -z);
        const auto result = consumeContacts(candidate, state, events, &legal, Flight::Unknown, view);
        CHECK(result.ok() && result.last.winner == right);
        CHECK(state.games[0] == 0 && state.games[1] == 1 && state.score[1] == 1);
        CHECK(events.items[5].side == 1 && events.items[2].position.z == z);
    }
}

void singleAward() {
    using K = tt::Kind;
    for (bool net : {true, false}) {
        for (bool miss : {true, false}) {
            for (bool duplicate : {false, true}) {
                Match rules;
                tt::Snapshot state{};
                state.tick = 71;
                tt::Events raw{};
                auto add = [&](K kind, double z, int player = 0) {
                    raw.items[raw.count++] = {71, kind, player, {0, 0.78, z}, 2};
                };
                add(K::serve, 1.54);
                add(K::paddle, 1.54);
                if (duplicate) add(K::paddle, 1.54);
                add(K::table, 0.8);
                if (net) add(K::net, 0);
                add(K::table, miss ? 0.5 : -0.5);
                add(K::floor, -2);
                add(K::floor, -2);
                auto original = raw;
                auto result = consumeContacts(rules, state, raw, &legal);
                CHECK(result.ok() && result.last.rallyEnded());
                const bool let = net && !miss;
                CHECK(result.last.call == (let ? Call::Let : Call::Point));
                CHECK(raw.count == original.count + 1);
                CHECK(raw.items[original.count].kind == (let ? K::let : K::point));
                CHECK(rules.lastRally().strokes == 1 && rules.lastRally().id == 1);
                CHECK(state.score[0] == int(!miss && !net) && state.score[1] == int(miss));
                CHECK(!consumeContacts(rules, state, raw, &legal).ok());
                CHECK(!consumeContacts(rules, state, original, &legal).ok());
                CHECK(rules.lastRally().id == 1 && raw.count == original.count + 1);
                CHECK(rules.score().points.total() == (let ? 0u : 1u));
                CHECK(rules.apply({72, A::TossBall, left}).accepted());
            }
        }
    }
    Match rules;
    tt::Events contaminated{};
    contaminated.items[0].kind = K::serve;
    contaminated.items[1].kind = K::floor;
    contaminated.items[2].kind = K::point;
    contaminated.count = 3;
    tt::Snapshot state{};
    CHECK(consumeContacts(rules, state, contaminated).status == Status::BadContact);
    CHECK(rules.lastRally().id == 0 && state.score[1] == 0);
}

void timeouts() {
    constexpr Tick minute = 60 * tt::Hz;
    Fixture f({3});
    CHECK(!f.send(A::RequestTimeout, left).accepted());
    CHECK(f.land().accepted());
    CHECK(!f.send(A::RequestTimeout, left).accepted());
    CHECK(f.send(A::Out).winner == left);
    const auto previous = f.rules.lastRally();
    const auto begin = ++f.tick;
    CHECK(f.rules.apply({begin, A::RequestTimeout, left}).call == Call::Timeout);
    CHECK(f.rules.phase() == Phase::Timeout && !f.rules.live());
    CHECK(f.rules.timeout().waiting(left) && f.rules.timeout().available(right));
    CHECK(!f.rules.apply({begin, A::RequestTimeout, left}).accepted());
    CHECK(!f.send(A::TossBall, left).accepted());
    CHECK(!f.send(A::RequestTimeout, right).accepted());
    CHECK(!f.send(A::Resume, right).accepted());
    CHECK(!f.rules.apply({f.tick, A::GameClock, Player::None, {}, 600*tt::Hz}).accepted());
    CHECK(!f.rules.score().expedite);
    CHECK(f.send(A::Resume, left).call == Call::Resume);
    CHECK(f.rules.phase() == Phase::Ready && f.rules.lastRally().id == previous.id);
    CHECK(f.rules.score().points.a == 1 && f.server() == left);
    CHECK(!f.send(A::RequestTimeout, left).accepted());
    for (int i = 0; i < 10; ++i) f.point(left);
    CHECK(!f.send(A::RequestTimeout, right).accepted());
    CHECK(f.send(A::NextGame).accepted());
    f.point(right);
    CHECK(!f.send(A::RequestTimeout, left).accepted());
    CHECK(f.send(A::RequestTimeout, right).accepted());
    f.tick += minute - 2;
    CHECK(f.send(A::IntervalTick).call == Call::Clock);
    CHECK(f.rules.phase() == Phase::Timeout && f.rules.timeout().remaining(f.tick) == 1);
    CHECK(f.send(A::IntervalTick).call == Call::Resume);
    CHECK(f.rules.phase() == Phase::Ready && f.rules.timeout().remaining(f.tick) == 0);
    CHECK(!f.send(A::RequestTimeout, right).accepted());

    Fixture both;
    both.point(right);
    CHECK(both.send(A::RequestTimeout, right).accepted());
    CHECK(both.rules.apply({both.tick, A::RequestTimeout, left}).accepted());
    CHECK(both.rules.timeout().waiting(left) && both.rules.timeout().waiting(right));
    CHECK(both.send(A::Resume, right).call == Call::Clock);
    CHECK(both.rules.phase() == Phase::Timeout && !both.rules.timeout().waiting(right));
    CHECK(!both.send(A::Resume, right).accepted());
    CHECK(both.send(A::Resume, left).call == Call::Resume);
    CHECK(!both.rules.timeout().available(left) && !both.rules.timeout().available(right));
    CHECK(both.send(A::RequestExpedite).expediteStarted);
    CHECK(both.rules.apply({++both.tick, A::GameClock, Player::None, {}, 71}).call == Call::Clock);
    CHECK(both.rules.score().expedite);
    Fixture practice({3, left, left, Mode::ServePractice});
    CHECK(practice.land().call == Call::Drill);
    CHECK(!practice.send(A::RequestTimeout, right).accepted());
}

void reviewWindow() {
    Fixture consecutive;
    consecutive.point(left);
    auto previous = consecutive.rules.lastRally();
    consecutive.tick += 240;
    consecutive.point(right);
    auto target = consecutive.rules.lastRally();
    consecutive.tick += 240;
    consecutive.point(left);
    auto next = consecutive.rules.lastRally();
    auto bounded = isolatedClip(target, 0, next.end, 720, 720, &previous, &next);
    CHECK(bounded && !bounded->contains(previous.end) && !bounded->contains(next.begin));
    CHECK(bounded->contains(target.begin) && bounded->contains(target.end));
    CHECK(bounded->last == next.begin - 1 && bounded->first == previous.end + 1);
    CHECK(!isolatedClip(target, 0, next.end, 0, 0, &next, &previous));

    Fixture f;
    CHECK(!clip(f.rules.lastRally(), 0, 0));
    f.tick = 100;
    CHECK(f.send(A::TossBall, left).accepted());
    CHECK(!clip(f.rules.currentRally(), 0, 101));
    f.tick = 190;
    CHECK(f.send(A::Strike, left, legal).accepted());
    CHECK(f.send(A::TopBounce, left).accepted());
    CHECK(f.send(A::TopBounce, right).accepted());
    CHECK(f.send(A::Out).winner == left);
    const auto r = f.rules.lastRally();
    CHECK(!clip(r, 0, r.end - 1) && !clip(r, r.end + 1, r.end + 2));
    const auto whole = clip(r, 0, 240, UINT64_MAX, UINT64_MAX);
    CHECK(whole && !whole->missingStart && whole->first == 0 && whole->last == 240);
    const auto partial = clip(r, 192, 200);
    CHECK(partial && partial->missingStart && partial->first == 192 && partial->last == r.end);
    CHECK(!partial->contains(r.serviceStrike) && partial->contains(r.receiverBounce));
    CHECK(!partial->contains(std::nullopt));
    const auto finalTick = clip(r, r.end, r.end);
    CHECK(finalTick && finalTick->first == r.end && finalTick->last == r.end);
    CHECK(f.land(true).call == Call::Let);
    CHECK(clip(f.rules.lastRally(), r.end, f.tick).has_value());
    for (Tick oldest = 0; oldest <= 210; ++oldest) {
        for (Tick newest = oldest; newest <= 220; ++newest) {
            const auto segment = clip(r, oldest, newest, 24, 12);
            CHECK(bool(segment) == (oldest <= r.end && newest >= r.end));
            if (segment) {
                CHECK(segment->contains(r.end));
                CHECK(segment->first >= oldest && segment->last <= newest);
                CHECK(segment->missingStart == (r.begin < oldest));
            }
        }
    }
}

void recentRallies() {
    Fixture f;
    RecentRallies<4> history;
    CHECK(!history.at(0) && !history.select(0, 0, 0));
    CHECK(!history.record(f.rules.currentRally()));
    for (unsigned i = 0; i < 1000; ++i) {
        if (i % 3 == 0) CHECK(f.land(true).call == Call::Let);
        else f.point(i % 2 ? left : right);
        const auto& rally = f.rules.lastRally();
        CHECK(history.record(rally) && !history.record(rally));
        CHECK(history.size() == std::min(4u, i + 1));
        for (std::size_t age = 0; age < history.size(); ++age) {
            const auto* record = history.at(age);
            CHECK(record && record->id == i + 1 - age);
            const auto segment = history.select(age, 0, f.tick, 720, 720);
            CHECK(segment && segment->contains(record->end));
            if (age) CHECK(!segment->contains(history.at(age - 1)->begin));
            if (age + 1 < history.size()) CHECK(!segment->contains(history.at(age + 1)->end));
        }
    }
    CHECK(!history.at(4) && !history.at(SIZE_MAX));
    CHECK(!history.select(SIZE_MAX, 0, f.tick));
    auto saved = f;
    f.point(right);
    CHECK(history.record(f.rules.lastRally()));
    f.point(left);
    CHECK(history.record(f.rules.lastRally()));
    history.rewind(saved.tick);
    CHECK(history.size() == 2 && history.at(0)->id == 1000);
    saved.point(left);
    auto replacement = saved.rules.lastRally();
    auto malformed = replacement;
    malformed.seed++;
    CHECK(!history.record(malformed));
    malformed = replacement;
    malformed.id += 2;
    CHECK(!history.record(malformed));
    CHECK(history.record(replacement) && history.at(0)->winner == left);
    history.rewind(0);
    CHECK(history.size() == 0 && !history.at(0));
    RecentRallies<1> single;
    CHECK(single.record(replacement));
    saved.point(right);
    CHECK(single.record(saved.rules.lastRally()) && single.at(0)->winner == right);
    auto bounded = single.select(0, 0, saved.tick, 720);
    CHECK(bounded && !bounded->contains(replacement.end));
    single.clear();
    CHECK(single.record(saved.rules.lastRally()));
    bounded = single.select(0, 0, saved.tick, 720);
    CHECK(bounded && bounded->first == saved.rules.lastRally().begin);
    single.rewind(0);
    Fixture fresh;
    fresh.tick = 300;
    fresh.point(left);
    CHECK(single.record(fresh.rules.lastRally()));
    const auto lead = single.select(0, 0, fresh.tick, 120);
    CHECK(lead && lead->first == 181);
    single.clear();
    CHECK(!single.at(0));
}

void finishingSequence() {
    Fixture f;
    f.tick = 120;
    CHECK(f.land().accepted());
    f.tick = 340;
    CHECK(f.send(A::Strike, right).accepted());
    f.tick = 506;
    CHECK(f.send(A::Out).winner == left);
    const auto& r = f.rules.lastRally();
    const auto whole = clip(r, 0, 920, 0, 240);
    CHECK(whole && !finishClip(r, *whole, 0));
    for (Tick frames = 1; frames <= 960; ++frames) {
        auto cut = finishClip(r, *whole, frames, 60);
        CHECK(cut && cut->contains(507) && cut->first >= whole->first && cut->last <= whole->last);
        CHECK(cut->last - cut->first < frames);
        CHECK(cut->contains(r.lastStrike) == (frames >= 167));
        CHECK(cut->first >= 281 && (frames < 227 || cut->first == 281));
    }
    auto single = finishClip(r, *whole, 1);
    CHECK(single->first == 507 && single->last == 507);
    auto broken = *whole;
    broken.last = 280;
    CHECK(!finishClip(r, broken, 240));
    CHECK(f.send(A::TossBall, f.server()).accepted());
    CHECK(f.send(A::Out).accepted());
    const auto& miss = f.rules.lastRally();
    const auto outcome = finishClip(miss, *clip(miss, 0, miss.end), UINT64_MAX);
    CHECK(outcome && outcome->first == miss.begin && outcome->last == miss.end);
}

void contactsInClip() {
    for (bool landed : {false, true}) {
        Fixture net;
        net.serve();
        net.send(A::TopBounce, left);
        net.send(A::Net);
        const auto touch = net.tick;
        if (landed) net.send(A::TopBounce, right);
        else net.send(A::Out);
        const auto& record = net.rules.lastRally();
        const auto marker = focus(record, *clip(record, 0, net.tick));
        CHECK(marker && marker->kind == tt::Kind::net && marker->tick == touch);
        CHECK(!focus(record, *clip(record, net.tick, net.tick)));
    }
    Fixture f;
    f.land();
    f.send(A::Strike, right);
    const auto hit = f.tick;
    f.send(A::Net);
    f.send(A::TopBounce, left);
    f.send(A::Out);
    const auto& r = f.rules.lastRally();
    for (Tick from = hit; from <= hit + 3; ++from) {
        const auto marker = focus(r, *clip(r, from, r.end));
        if (from == hit + 3) CHECK(!marker);
        else {
            CHECK(marker && marker->tick == from);
            CHECK(marker->kind == (from == hit ? tt::Kind::paddle :
                                  from == hit + 1 ? tt::Kind::net : tt::Kind::table));
        }
    }
    Fixture miss;
    miss.send(A::TossBall, left);
    miss.send(A::Out);
    const auto& fault = miss.rules.lastRally();
    CHECK(!focus(fault, *clip(fault, 0, miss.tick)));
}

void reviewServiceOrder() {
    for (auto server : {left, right}) for (bool expedite : {false, true}) {
        Fixture f({3, server});
        if (expedite) CHECK(f.send(A::RequestExpedite).expediteStarted);
        for (unsigned i = 0; i < 11; ++i) f.point(server);
        const auto won = f.rules.lastRally();
        CHECK(f.send(A::NextGame).accepted());
        CHECK(f.land(true).call == Call::Let);
        auto retry = f.rules.lastRally();
        CHECK(retry.firstServer == server && follows(won, retry));
        retry.before.server = retry.after.server = server;
        CHECK(!follows(won, retry));
        if (!expedite) CHECK(!archivedCue(retry));
        auto draw = f.rules.lastRally();
        draw.firstServer = other(server);
        CHECK(!follows(won, draw));
    }
}

void reviewFrameEvents() {
    Fixture f;
    const auto result = f.point(left);
    const auto& r = f.rules.lastRally();
    tt::Snapshot state{};
    state.tick = static_cast<unsigned>(*r.serviceStrike);
    state.phase = tt::Phase::rally;
    tt::Events batch{};
    batch.items[batch.count++] = {state.tick, tt::Kind::paddle, 0, {}, 1};
    CHECK(rallyFrameMatches(r, state, batch));
    for (int i = 0; i < 5; ++i) {
        auto bad = batch;
        auto& event = bad.items[bad.count++];
        event = {state.tick, tt::Kind::table, 0, {}, 1};
        switch (i) {
        case 0: event.kind = tt::Kind::point; break;
        case 1: --event.tick; break;
        case 2: event.side = 2; break;
        case 3: event.position.z = NAN; break;
        case 4: event.speed = -1; break;
        }
        CHECK(!rallyFrameMatches(r, state, bad));
    }
    for (auto n : {-1, 17}) {
        batch.count = n;
        CHECK(!rallyFrameMatches(r, state, batch));
    }
    state.tick = static_cast<unsigned>(r.end);
    batch.count = 1;
    batch.items[0] = {state.tick, tt::Kind::floor, 1, {}, 1};
    CHECK(publish(f.rules, result, state, batch));
    CHECK(rallyFrameMatches(r, state, batch));
    batch.items[0].side = 2;
    CHECK(!rallyFrameMatches(r, state, batch));
}

void forkedClip() {
    Fixture first, second;
    first.point(left);
    second.point(right);
    // Restart at the same clock after different point outcomes.
    first.tick = second.tick = 100;
    first.point(left);
    second.point(left);
    const auto& a = first.rules.lastRally();
    const auto& b = second.rules.lastRally();
    CHECK(a.end == b.end && a.id == b.id && a.reason == b.reason &&
          a.winner == b.winner && a.seed == b.seed);
    const auto cut = clip(a, 0, a.end);
    CHECK(cut && cut->belongsTo(a) && focus(a, *cut));
    CHECK(!cut->belongsTo(b) && !focus(b, *cut) && !finishClip(b, *cut, 40));
    auto earlier = a;
    --earlier.begin;
    CHECK(completed(earlier) && !cut->belongsTo(earlier));
    auto longer = a;
    longer.bestOf = 7;
    CHECK(completed(longer) && !cut->belongsTo(longer));
}

void reviewContactOrder() {
    Fixture f;
    f.point(right);
    const auto played = f.rules.lastRally();
    CHECK(completed(played));
    for (int i = 0; i < 10; ++i) {
        auto broken = played;
        switch (i) {
        case 0: broken.receiverBounce.reset(); break;
        case 1: broken.lastBounce = broken.serverBounce; break;
        case 2: broken.firstReturnStrike.reset(); break;
        case 3: broken.firstReturnBounce.reset(); break;
        case 4: broken.returns = 2; break;
        case 5: broken.strokes += 2; break;
        case 6: ++broken.nets; break;
        case 7: broken.lastStrike.reset(); break;
        case 8: broken.serviceStrike.reset(); break;
        case 9: broken.lastStrike = broken.firstReturnBounce; break;
        }
        CHECK(!completed(broken));
    }
    CHECK(f.land().accepted());
    CHECK(f.send(A::Strike, right).accepted());
    CHECK(f.send(A::Net).accepted());
    CHECK(f.send(A::Interrupt).call == Call::Let);
    CHECK(completed(f.rules.lastRally()));
    Fixture feed({1, left, left, Mode::RallyPractice});
    CHECK(feed.send(A::Feed, left).accepted());
    CHECK(feed.send(A::TopBounce, right).accepted());
    CHECK(feed.send(A::Strike, right).accepted());
    CHECK(feed.send(A::Out).call == Call::Drill);
    CHECK(completed(feed.rules.lastRally()));
}

void adjacentScores() {
    Fixture one, two;
    one.point(left);
    const auto first = one.rules.lastRally();
    two.point(right);
    two.point(left);
    const auto alternate = two.rules.lastRally();
    CHECK(completed(first) && completed(alternate));
    RecentRallies<2> recent;
    CHECK(recent.record(first));
    CHECK(!recent.record(alternate) && recent.size() == 1);
    CHECK(!isolatedClip(first, 0, alternate.end, 0, 720, nullptr, &alternate));
    CHECK(!isolatedClip(alternate, 0, alternate.end, 720, 0, &first, nullptr));
    CHECK(one.land(true).call == Call::Let);
    CHECK(recent.record(one.rules.lastRally()));
    CHECK(one.send(A::RequestExpedite).expediteStarted);
    one.point(left);
    CHECK(recent.record(one.rules.lastRally()));
    for (int i = 2; i < 11; ++i) {
        one.point(left);
        CHECK(recent.record(one.rules.lastRally()));
    }
    CHECK(one.send(A::NextGame).accepted());
    one.point(right);
    CHECK(recent.record(one.rules.lastRally()));
}

void reviewScoreTransition() {
    for (const auto server : {left, right}) {
        Fixture f({3, server});
        const auto decision = f.point(server);
        auto replay = f.rules.lastRally();
        tt::Snapshot state{};
        tt::Events events{};
        state.tick = static_cast<unsigned>(replay.end);
        CHECK(publish(f.rules, decision, state, events));
        CHECK(rulingMatches(replay, state, events));
        replay.before.points.add(other(server));
        CHECK(!rulingMatches(replay, state, events));
        CHECK(!clip(replay, 0, replay.end));
        replay = f.rules.lastRally();
        replay.before.server = other(server);
        CHECK(!rulingMatches(replay, state, events));
        replay = f.rules.lastRally();
        replay.bestOf = 0; // Legacy clips carry no match-point information.
        CHECK(clip(replay, 0, replay.end) && !archivedCue(replay));
    }
}

void clipIdentity() {
    Fixture f;
    f.point(left);
    const Replay r = f.rules.lastRally();
    const auto cut = *clip(r, 0, 30, 20, 20);
    auto bad = r;
    bad.lastStrike = r.begin - 1;
    CHECK(!focus(bad, cut));
    CHECK(!clip(bad, 0, 30));
    RecentRallies<3> recent;
    CHECK(!recent.record(bad));
    bad = r;
    bad.lastBounce = r.end + 1;
    CHECK(!recent.record(bad));
    bad = r;
    bad.seed++;
    CHECK(!focus(bad, cut) && !finishClip(bad, cut, 10));
    bad = r;
    bad.id++;
    CHECK(!finishClip(bad, cut, 10));
    bad = r;
    bad.winner = right;
    CHECK(!focus(bad, cut));
    bad = r;
    bad.begin = r.end + 2;
    CHECK(!finishClip(bad, cut, 10, 0));
    CHECK(recent.record(r));
    f.point(right);
    auto next = f.rules.lastRally();
    next.seed++;
    CHECK(!isolatedClip(next, 0, 30, 60, 60, &r, nullptr));
    next.seed = r.seed;
    next.id += 1;
    CHECK(!isolatedClip(next, 0, 30, 60, 60, &r, nullptr));
    CHECK(recent.size() == 1 && recent.at(0)->winner == left);
}

void measuredPlacements() {
    for (auto z : {-1.014, 1.014}) {
        auto p = placementAt({z > 0 ? -0.267 : 0.267, 0.78, z});
        CHECK(p && p->rightMm == 267 && p->depthMm == 1014);
    }
    auto rim = placementAt({0.771, 0.775, -1.37});
    CHECK(rim && rim->rightMm == 763 && rim->depthMm == 1370);
    for (double x : {-1., 1.}) for (double z : {-1., 1.}) {
        // A centre 12 mm past the sideline, 12 mm beyond the baseline
        // and 10 mm high can meet the corner. Moving 2 mm out cannot.
        CHECK(placementAt({x * .7745, .770, z * 1.382}));
        CHECK(!placementAt({x * .7765, .770, z * 1.382}));
    }
    CHECK(!placementAt({0, .781, .7}));
    CHECK(!placementAt({0.8, 0.78, 0.2}) && !placementAt({0, 0.76, -1.1}));
    CHECK(!placementAt({NAN, 0.78, -0.2}));
    Fixture f({3, left, left, Mode::RallyPractice});
    CHECK(f.send(A::Feed, left).accepted());
    CHECK(!f.rules.apply({++f.tick, A::TopBounce, right, {}, 0, Placement{-764, 0}}).accepted());
    CHECK(f.rules.apply({++f.tick, A::TopBounce, right, {}, 0, Placement{400, 720}}).accepted());
    CHECK(f.send(A::Strike, right).accepted());
    CHECK(f.rules.apply({++f.tick, A::TopBounce, left, {}, 0, Placement{-320, 431}}).accepted());
    CHECK(f.send(A::Strike, left).accepted());
    CHECK(f.rules.apply({++f.tick, A::TopBounce, right, {}, 0, Placement{0, 1000}}).accepted());
    CHECK(f.send(A::Out).call == Call::Drill);
    auto& r = f.rules.lastRally();
    CHECK(r.openingPlacement && r.openingPlacement->rightMm == 400);
    CHECK(r.firstReturnPlacement && r.firstReturnPlacement->depthMm == 431);
    CHECK(r.returns == 2);
    CHECK(r.firstReturnStrike == 4 && r.firstReturnBounce == 5);
    CHECK(r.lastStrike == 6 && r.lastBounce == 7 && !r.firstReturnNet);
}

void targets() {
    const Target target{{200, 700}, 50};
    Fixture f({1, right, left, Mode::ServePractice});
    CHECK(f.land(true).call == Call::Let);
    CHECK(assess(f.rules.lastRally(), target).outcome == Outcome::Retry);
    CHECK(f.land().call == Call::Drill);
    CHECK(assess(f.rules.lastRally(), target).outcome == Outcome::Unmeasured);
    auto fault = legal;
    fault.riseMm = 159;
    CHECK(f.serve(fault).call == Call::Drill);
    CHECK(assess(f.rules.lastRally(), target).outcome == Outcome::Fault);
    for (int x : {230, 231}) {
        CHECK(f.serve().accepted());
        CHECK(f.send(A::TopBounce, right).accepted());
        CHECK(f.rules.apply({++f.tick, A::TopBounce, left, {}, 0,
                             Placement{static_cast<std::int16_t>(x), 740}}).call == Call::Drill);
        auto grade = assess(f.rules.lastRally(), target);
        CHECK(grade.measured() && grade.trainee == right);
        CHECK((grade.outcome == Outcome::OnTarget) == (x == 230));
        CHECK(grade.depthMm == 40 && grade.lateralMm == x - 200);
        CHECK(assess(f.rules.lastRally(), {{0, 0}, 65535}).outcome == Outcome::OnTarget);
        CHECK(assess(f.rules.lastRally(), {{900, 0}, 5}).outcome == Outcome::Unavailable);
    }
    Fixture r({1, right, left, Mode::RallyPractice});
    CHECK(r.send(A::Feed, right).accepted());
    CHECK(r.send(A::Out).call == Call::RetryFeed);
    CHECK(assess(r.rules.lastRally(), target).outcome == Outcome::Retry);
    CHECK(r.send(A::Feed, right).accepted());
    CHECK(r.send(A::TopBounce, left).accepted());
    CHECK(r.send(A::Strike, left).accepted());
    CHECK(r.rules.apply({++r.tick, A::TopBounce, right, {}, 0, target.centre}).accepted());
    CHECK(r.send(A::Strike, right).accepted());
    CHECK(r.send(A::TopBounce, left).accepted());
    CHECK(r.send(A::Out).winner == right);
    auto grade = assess(r.rules.lastRally(), target);
    CHECK(grade.outcome == Outcome::OnTarget && grade.trainee == left);
    Fixture match;
    match.point(right);
    CHECK(assess(match.rules.lastRally(), target).outcome == Outcome::Unavailable);
}

void practiceTotals() {
    Fixture f({1, left, left, Mode::ServePractice, 773});
    PracticeLog log(f.rules);
    const Target target{{0, 700}, 100};
    auto record = [&](Outcome expected) {
        const auto& r = f.rules.lastRally();
        auto grade = log.record(r);
        CHECK(grade && grade->outcome == expected);
        for (unsigned frame = 0; frame < 60; ++frame)
            CHECK(!log.record(r));
    };
    auto place = [&](Placement p) {
        CHECK(log.arm(f.rules, target));
        CHECK(!log.arm(f.rules, {{100, 100}, 300}));
        CHECK(f.serve().accepted());
        CHECK(!log.arm(f.rules, {p, 100}));
        CHECK(f.send(A::TopBounce, left).accepted());
        CHECK(f.rules.apply({++f.tick, A::TopBounce, right, {}, 0, p}).call == Call::Drill);
    };
    place({20, 640});
    record(Outcome::OnTarget);
    CHECK(log.arm(f.rules, target));
    CHECK(f.land(true).call == Call::Let);
    record(Outcome::Retry);
    CHECK(log.totals().attempts() == 1 && log.totals().streak == 1);
    CHECK(log.arm(f.rules, target));
    CHECK(f.land().call == Call::Drill);
    record(Outcome::Unmeasured);
    place({-20, 760});
    record(Outcome::OnTarget);
    CHECK(log.totals().bestStreak == 2 && log.totals().lateralSumMm == 0);
    auto checkpoint = log;
    const auto saved = f;
    place({250, 710});
    record(Outcome::OffTarget);
    CHECK(log.totals().streak == 0 && log.totals().onTarget == 2);
    CHECK(log.totals().measured() == 3 && log.totals().unmeasured == 1);
    CHECK(log.totals().lateralSumMm == 250 && log.totals().depthSumMm == 10);
    log = checkpoint;
    f = saved;
    CHECK(!log.arm(f.rules, {{1000, 700}, 100}));
    CHECK(log.arm(f.rules, target));
    CHECK(f.send(A::TossBall, left).accepted());
    CHECK(f.send(A::Out).call == Call::Drill);
    auto wrong = f.rules.lastRally();
    ++wrong.seed;
    CHECK(!log.record(wrong));
    CHECK(log.target() && log.target()->centre.depthMm == 700);
    record(Outcome::Fault);
    CHECK(log.totals().faults == 1 && log.totals().attempts() == 4);
    CHECK(log.totals().measured() == 2 && log.totals().retries == 1);
    CHECK(log.totals().depthSumMm == 0 && log.totals().streak == 0);
}

void reportGames() {
    Fixture f({3, right, right, Mode::Singles, 17});
    Report<3> report(f.rules);
    CHECK(report.supported() && !report.game(0) && !report.game(1));
    CHECK(!Report<2>(f.rules).supported());
    CHECK(!Report<>(Match({5, right, left, Mode::ServePractice})).supported());
    CHECK(!report.record(f.rules));
    for (auto winner : {right, left, right}) {
        for (int i = 0; i != 11; ++i) {
            const auto result = f.point(winner);
            CHECK(report.record(f.rules));
            CHECK(!report.record(f.rules));
            CHECK(report.game(f.rules.score().game)->points.get(winner) == unsigned(i + 1));
            if (result.gameWon && !result.matchWon) CHECK(f.send(A::NextGame).accepted());
        }
    }
    CHECK(report.winner() == right && report.attempts() == 33);
    CHECK(report.games().a == 1 && report.games().b == 2);
    CHECK(report.game(1)->points.b == 11 && report.game(2)->points.a == 11);
    CHECK(report.game(3)->points.b == 11 && !report.game(4));
    CHECK(report.totals().points.a == 11 && report.totals().points.b == 22);
    Fixture different;
    Report<> gap(different.rules);
    different.point(left);
    const auto saved = different;
    different.point(right);
    CHECK(gap.poll(different.rules) == Observation::Gap && !gap.attempts());
    CHECK(gap.record(saved.rules) && gap.record(different.rules));
    CHECK(gap.poll(different.rules) == Observation::Unchanged);
    CHECK(gap.poll(saved.rules) == Observation::Rewind);
    CHECK(gap.poll(f.rules) == Observation::Incompatible);
    auto fork = saved;
    fork.point(left);
    CHECK(gap.poll(fork.rules) == Observation::Conflict);
    fork.point(right);
    CHECK(gap.poll(fork.rules) == Observation::Conflict);
    CHECK(gap.attempts() == 2 && gap.totals().points.b == 1);
    different.point(right);
    CHECK(gap.poll(different.rules) == Observation::Recorded);
}

void serviceReport() {
    Fixture f;
    Report<> report(f.rules);
    auto record = [&] { CHECK(report.record(f.rules)); };
    CHECK(f.land(true).call == Call::Let);
    record();
    auto toss = legal;
    toss.doubtful = true;
    CHECK(f.serve(toss).call == Call::Warning);
    record();
    CHECK(f.serve(toss).call == Call::Point);
    record();
    CHECK(f.serve().accepted());
    CHECK(f.send(A::ThroughNet).call == Call::Point);
    record();
    CHECK(f.land().accepted());
    CHECK(f.send(A::Strike, left).accepted());
    CHECK(f.send(A::ThroughNet).call == Call::Point);
    record();
    f.point(left);
    record();
    CHECK(f.send(A::TossBall, left).accepted());
    CHECK(f.send(A::Interrupt).call == Call::Let);
    record();
    const auto& totals = report.totals();
    CHECK(totals.servicePoints.a == 2 && totals.servicePoints.b == 2);
    CHECK(totals.serviceWon.a == 0 && totals.serviceWon.b == 1);
    CHECK(totals.receiveWon.a == 1 && totals.receiveWon.b == 2);
    CHECK(totals.serviceFaults.a == 2 && totals.serviceFaults.b == 0);
    CHECK(totals.serviceLets.a == 1 && totals.warnings.a == 1);
    CHECK(totals.lets == 2 && report.attempts() == 7);
}

void reportExchanges() {
    Fixture f;
    Report<> report(f.rules);
    auto record = [&] { CHECK(report.record(f.rules)); };
    auto low = legal;
    low.riseMm = 159;
    CHECK(f.serve(low).call == Call::Point);
    record();
    CHECK(!report.totals().longest);
    CHECK(f.land(true).call == Call::Let);
    record();
    CHECK(!report.totals().longest);
    for (int count : {1, 5, 5, 0}) {
        const auto server = f.server();
        CHECK(f.land().accepted());
        auto hitter = other(server);
        for (int i = 0; i < count; ++i) {
            CHECK(f.send(A::Strike, hitter).accepted());
            hitter = other(hitter);
            CHECK(f.send(A::TopBounce, hitter).accepted());
        }
        CHECK(f.send(A::Strike, hitter).accepted());
        CHECK(f.send(A::Out).call == Call::Point);
        record();
    }
    const auto& s = report.totals();
    CHECK(s.longest && s.longest->attempt == 4);
    CHECK(s.longest->returns == 5 && s.longest->strokes == 7);
    CHECK(s.longest->winner == left && s.longest->begin < s.longest->end);
    CHECK(s.strokes == 20 && s.returns == 11 && s.mostStrokes == 7);
    Fixture tie;
    Report<> shots(tie.rules);
    tie.point(left);
    CHECK(shots.record(tie.rules) && shots.totals().mostStrokes == 1);
    CHECK(tie.land().accepted());
    CHECK(tie.send(A::Strike, right).accepted());
    CHECK(tie.send(A::Out).call == Call::Point);
    CHECK(shots.record(tie.rules) && shots.totals().mostStrokes == 2);
    CHECK(shots.totals().longest->attempt == 1);
}

void reportRuns() {
    Fixture f({3});
    Report<> report(f.rules);
    for (int i = 0; i < 11; ++i) {
        f.point(left);
        CHECK(report.record(f.rules));
        if (i == 6) {
            CHECK(f.land(true).call == Call::Let);
            CHECK(report.record(f.rules) && report.totals().run == 7);
        }
    }
    CHECK(f.send(A::NextGame).accepted());
    f.point(left);
    CHECK(report.record(f.rules));
    CHECK(report.totals().run == 1 && report.totals().bestRun.a == 11);
    const auto checkpoint = report;
    const auto state = f;
    f.point(left);
    CHECK(report.record(f.rules) && report.game(2)->bestRun.a == 2);
    report = checkpoint;
    f = state;
    f.point(right);
    CHECK(report.record(f.rules) && report.game(2)->bestRun.a == 1);
    CHECK(report.game(2)->bestRun.b == 1 && report.totals().lastWinner == right);
}

void serviceReviews() {
    // Independent, exhaustive combinations of the two position checks,
    // the 160 mm boundary and every explicit umpire observation.
    for (unsigned mask = 0; mask < 1024; ++mask) {
        const auto fails = [=](unsigned bit) { return bool(mask & (1u << bit)); };
        Toss facts{160 - int(fails(0)), !fails(1), !fails(2), !fails(3), !fails(4),
                   !fails(5), !fails(6), !fails(7), !fails(8), fails(9)};
        const auto review = reviewToss(facts);
        CHECK(review.includes(Reason::TossPosition) == (fails(4) || fails(5)));
        CHECK(review.includes(Reason::TossLow) == fails(0));
        CHECK(review.includes(Reason::Doubtful) == fails(9));
        CHECK(review.includes(Reason::Hidden) == fails(6));
        CHECK(review.includes(Reason::NotFalling) == fails(8));
        CHECK(!review.includes(Reason::None) && !review.includes(Reason::ReturnLimit));
        Fixture f;
        const auto result = f.serve(facts);
        CHECK(result.reason == review.primary);
        if (mask == 0) CHECK(result.call == Call::Continue);
        else if (mask == 512) CHECK(result.call == Call::Warning);
        else CHECK(result.call == Call::Point && result.winner == right);
    }
}

void serviceEvidenceChecks() {
    Fixture f({3, left, right});
    f.point(left);
    const auto& r = f.rules.lastRally();
    auto frames = [&](Tick tick, tt::Snapshot& state, tt::Events& events) {
        state.tick = static_cast<unsigned>(tick);
        state.phase = tt::Phase::rally;
        state.server = 0;
        state.ball.position = {0, tick == r.begin ? .94 : 1.9, -1.45};
        state.ball.velocity.y = tick == r.begin ? -1 : 8;
        events.items[events.count++] = {state.tick, tick == r.begin ? tt::Kind::serve
            : tt::Kind::paddle, 0, {}, 0};
        return true;
    };
    const auto evidence = serviceEvidence(r, 0, r.end, View::FixedCourt, frames);
    CHECK(evidence && evidence->lastIncomingY == -1 && evidence->sampledRiseMm == 0);
    CHECK(evidence->minEndClearanceMm > 59);
    CHECK(serviceEvidence(r, 0, r.end, View::FollowA, frames)->minEndClearanceMm < 0);
    CHECK(!serviceEvidence(r, r.begin + 1, r.end, View::FixedCourt, frames));
    CHECK(!serviceEvidence(r, 0, r.begin, View::FixedCourt, frames));
    auto stale = [&](Tick tick, tt::Snapshot& state, tt::Events& events) {
        frames(tick, state, events);
        events.items[0].side = 1;
        return true;
    };
    CHECK(!serviceEvidence(r, 0, r.end, View::FixedCourt, stale));
    for (auto kind : {tt::Kind::serve, tt::Kind::paddle, tt::Kind::net, tt::Kind::table, tt::Kind::floor}) {
        auto extra = [&](Tick tick, tt::Snapshot& state, tt::Events& events) {
            frames(tick, state, events);
            if (tick == r.begin) events.items[events.count++] = {state.tick, kind, 1, {}, 2};
            return true;
        };
        CHECK(!serviceEvidence(r, 0, r.end, View::FixedCourt, extra));
    }
    for (bool before : {false, true}) {
        auto mixed = [&](Tick tick, tt::Snapshot& state, tt::Events& events) {
            frames(tick, state, events);
            if (tick == *r.serviceStrike) {
                events.items[events.count++] = {state.tick, tt::Kind::net, 1, {}, 2};
                if (before) std::swap(events.items[0], events.items[1]);
            }
            return true;
        };
        CHECK(bool(serviceEvidence(r, 0, r.end, View::FixedCourt, mixed)) == !before);
    }
    for (Tick corrupt : {r.begin, *r.serviceStrike}) {
        auto mismatch = [&](Tick tick, tt::Snapshot& state, tt::Events& events) {
            frames(tick, state, events);
            if (tick == corrupt) state.score[1] = 1;
            return true;
        };
        CHECK(!serviceEvidence(r, 0, r.end, View::FixedCourt, mismatch));
    }
}

// Equal ticks do not establish event order. A net can be touched after
// the service lands, during the return, or after the ball is already dead.
void netEvidence() {
    using K = tt::Kind;
    for (auto server : {left, right}) for (bool liveNet : {false, true}) {
        Match rules({3, server});
        const auto receiver = other(server);
        const double sign = server == left ? 1 : -1;
        tt::Snapshot state{};
        state.tick = 100;
        tt::Events events{};
        auto add = [&](K kind, Player side, double z) {
            events.items[events.count++] = {state.tick, kind, int(side), {0, .78, z}, 2};
        };
        add(K::serve, server, sign * 1.54);
        add(K::paddle, server, sign * 1.54);
        add(K::table, server, sign * .5);
        add(K::table, receiver, -sign * .5);
        if (!liveNet) add(K::net, receiver, 0);
        add(K::paddle, receiver, -sign * .4);
        if (liveNet) add(K::net, receiver, 0);
        add(K::table, receiver, -sign * .2);
        add(K::net, receiver, 0);
        const auto result = consumeContacts(rules, state, events, &legal);
        CHECK(result.ok() && result.last.reason == Reason::BadReturn && result.last.winner == server);
        const auto& r = rules.lastRally();
        CHECK(r.nets == 1 && r.firstReturnNet == liveNet);
        auto read = [&](Tick tick, tt::Snapshot& s, tt::Events& e) {
            s = state;
            e = events;
            return tick == state.tick;
        };
        const auto evidence = failedReturnEvidence(r, 100, 100, read);
        CHECK(evidence && evidence->liveNet == liveNet && evidence->ownHalf && evidence->netAfterBounce);
        CHECK(evidence->bounceToStrike == 0 && evidence->strikeToDecision == 0);
        std::swap(events.items[4], events.items[5]);
        CHECK(!failedReturnEvidence(r, 100, 100, read));
        std::swap(events.items[4], events.items[5]);
        events.items[6].position.z *= -1;
        CHECK(!failedReturnEvidence(r, 100, 100, read));
    }
}

void interruptedService() {
    Fixture f;
    CHECK(f.serve().accepted());
    tt::Snapshot state{};
    state.phase = tt::Phase::rally;
    state.tick = unsigned(f.tick);
    tt::Events batch{};
    batch.count = int(std::size(batch.items));
    auto result = interruptPlay(f.rules, state, batch);
    CHECK(result.status == Status::Overflow && f.rules.live());
    CHECK(state.phase == tt::Phase::rally && !f.rules.lastRally().id);
    batch.count = 1;
    batch.items[0] = {state.tick, tt::Kind::point, 0, {}, 0};
    CHECK(interruptPlay(f.rules, state, batch).status == Status::BadContact);
    batch.items[0].kind = tt::Kind::paddle;
    --batch.items[0].tick;
    CHECK(interruptPlay(f.rules, state, batch).status == Status::BadContact);
    CHECK(batch.count == 1 && f.rules.live() && !f.rules.lastRally().id);
    batch.count = 0;
    state.server = 1;
    CHECK(interruptPlay(f.rules, state, batch).status == Status::InvalidSequence);
    state.server = 0;
    state.tick = 0;
    CHECK(!interruptPlay(f.rules, state, batch).ok());
    state.tick = unsigned(f.tick);
    CHECK(!interruptPlay(f.rules, state, batch, left).ok());
    CHECK(batch.count == 0 && f.rules.live());
    result = interruptPlay(f.rules, state, batch, right);
    CHECK(result.ok() && result.last.reason == Reason::Unready);
    CHECK(batch.count == 1 && batch.items[0].kind == tt::Kind::let);
    CHECK(rulingMatches(f.rules.lastRally(), state, batch));
    auto duplicate = batch;
    duplicate.items[1] = duplicate.items[0];
    duplicate.count = 2;
    CHECK(!rulingMatches(f.rules.lastRally(), state, duplicate));
    CHECK(state.phase == tt::Phase::point && f.rules.score().points.total() == 0);
    CHECK(!interruptPlay(f.rules, state, batch).ok() && batch.count == 1);
}

void deuceReviews() {
    Fixture f({1});
    Report<> report(f.rules);
    auto point = [&](Player p) {
        f.point(p);
        CHECK(report.record(f.rules));
    };
    for (unsigned i = 0; i < 10; ++i) {
        point(left);
        point(right);
    }
    CHECK(report.totals().deuceTies == 1 && f.rules.score().levelAtDeuce());
    for (int i = 0; i < 100; ++i) {
        point(right);
        CHECK(!f.rules.score().levelAtDeuce() && f.rules.score().deuce());
        CHECK(pressure(f.rules.score(), 1).matchPoint == right);
        const auto server = f.server();
        CHECK(f.serve().accepted());
        CHECK(f.send(A::Interrupt).call == Call::Let && report.record(f.rules));
        CHECK(f.server() == server);
        point(left);
    }
    point(right);
    point(right);
    const auto& stats = report.totals();
    CHECK(f.rules.phase() == Phase::Complete && stats.deuceTies == 101);
    CHECK(stats.extendedPoints.a == 100 && stats.extendedPoints.b == 102);
    CHECK(stats.extendedGames.total() == 1 && stats.extendedGames.b == 1);
    CHECK(stats.matchPoints.saved.a == 100 && stats.matchPoints.converted.b == 1);
    CHECK(stats.lets == 100 && pressure(f.rules.score(), 1).gamePoint == Player::None);
}

// Same score, very different rulings. Track real opportunities through
// replayed services, service faults and a live net cord in the rally.
void deuceNetReviews() {
    for (auto opener : {left, right}) {
        const auto receiver = other(opener);
        Fixture f({1, opener});
        Report<> report(f.rules);
        RecentRallies<4> archive;
        auto record = [&]() {
            CHECK(report.record(f.rules));
            const auto& r = f.rules.lastRally();
            CHECK(archive.record(r));
            const auto call = archivedCue(r);
            CHECK(call);
            return *call;
        };
        auto reject = [&](Replay bad) {
            CHECK(!archivedCue(bad) && !completed(bad) && !clip(bad, 0, bad.end));
        };
        for (int i = 0; i < 20; ++i) {
            f.point(i % 2 ? receiver : opener);
            record();
        }
        CHECK(f.server() == opener && f.rules.score().levelAtDeuce());
        const auto chances = report.totals().matchPoints.chances.total(); // includes 10–9
        CHECK(f.land(true).call == Call::Let);
        const auto tie = record();
        CHECK(tie.raiseHand && tie.levelAtDeuce && !valid(tie.signalServer));
        auto bad = f.rules.lastRally();
        bad.lastNet.reset();
        bad.nets = 0;
        reject(bad);
        bad = f.rules.lastRally();
        bad.reason = Reason::BadServe;
        reject(bad);

        auto net = [&]() {
            CHECK(f.serve().accepted());
            CHECK(f.send(A::TopBounce, f.server()).accepted());
            CHECK(f.send(A::Net).accepted());
            CHECK(f.send(A::Net).accepted());
        };
        net();
        CHECK(f.send(A::Out).winner == receiver);
        const auto advantage = record();
        CHECK(advantage.matchPoint == receiver && advantage.signalServer == receiver);
        CHECK(advantage.firstPoints == 11 && advantage.secondPoints == 10);
        bad = f.rules.lastRally();
        bad.reason = Reason::NetServe;
        reject(bad);
        bad = f.rules.lastRally();
        bad.strokeToss.riseMm = 159;
        reject(bad);
        net();
        CHECK(f.send(A::Obstruction, opener).call == Call::Let);
        const auto retry = record();
        CHECK(retry.raiseHand && retry.matchPoint == receiver && !valid(retry.signalServer));
        CHECK(f.server() == receiver && report.totals().matchPoints.chances.total() == chances);
        net();
        CHECK(f.send(A::TopBounce, receiver).winner == opener);
        CHECK(record().levelAtDeuce && f.server() == opener);
        CHECK(report.totals().matchPoints.saved.get(opener) == 1);

        CHECK(f.land().accepted());
        CHECK(f.send(A::Strike, receiver).accepted());
        CHECK(f.send(A::Net).call == Call::Continue);
        CHECK(f.send(A::TopBounce, opener).call == Call::Continue);
        CHECK(f.send(A::Out).winner == receiver);
        CHECK(record().matchPoint == receiver);
        bad = f.rules.lastRally();
        bad.reason = Reason::BadServe;
        reject(bad);
        bad = f.rules.lastRally();
        bad.receiverReturns = 0;
        reject(bad);
        CHECK(f.point(receiver).matchWon);
        const auto final = record();
        CHECK(final.first == receiver && final.firstPoints == 13 && final.secondPoints == 11);
        const auto& stats = report.totals();
        CHECK(stats.matchPoints.converted.get(receiver) == 1 && stats.deuceTies == 2);
        CHECK(stats.serviceLets.total() == 2 && stats.serviceFaults.total() == 2);
        CHECK(stats.extendedPoints.total() == 4 && stats.extendedGames.get(receiver) == 1);
    }
}

void firstReturns() {
    for (auto server : {left, right}) {
        const auto receiver = other(server);
        Fixture f({3, server});
        Report<> report(f.rules);
        const auto check = [&](Opening result) {
            CHECK(report.record(f.rules));
            CHECK(opening(f.rules.lastRally()) == result);
        };
        CHECK(f.land(true).call == Call::Let);
        check(Opening::Other);
        CHECK(f.land().accepted());
        CHECK(f.send(A::Strike, receiver).accepted());
        CHECK(f.send(A::Interrupt).call == Call::Let);
        check(Opening::Other);
        CHECK(f.land().accepted());
        CHECK(f.send(A::Strike, receiver).accepted());
        CHECK(f.send(A::Net).accepted());
        CHECK(f.send(A::TopBounce, receiver).reason == Reason::BadReturn);
        check(Opening::Failed);
        CHECK(f.rules.lastRally().firstReturnNet && !f.rules.lastRally().firstReturnBounce);
        CHECK(f.land().accepted());
        CHECK(f.send(A::TopBounce, receiver).reason == Reason::NoReturn);
        check(Opening::Unreturned);
        CHECK(f.serve().accepted());
        CHECK(f.send(A::ThroughNet).reason == Reason::ThroughNet);
        check(Opening::ServiceFault);
        CHECK(f.land().accepted());
        CHECK(f.send(A::Strike, server).accepted());
        CHECK(f.send(A::ThroughNet).reason == Reason::ThroughNet);
        check(Opening::Failed);
        CHECK(f.serve().accepted());
        CHECK(f.send(A::Obstruction, receiver).accepted());
        check(Opening::Other);
        CHECK(f.land().accepted());
        CHECK(f.send(A::Strike, receiver).accepted());
        CHECK(f.send(A::TopBounce, server).accepted());
        CHECK(f.send(A::Strike, server).accepted());
        CHECK(f.send(A::TopBounce, receiver).accepted());
        CHECK(f.send(A::Out).winner == server);
        check(Opening::Returned);
        const auto& totals = report.totals();
        CHECK(totals.serviceFaults.get(receiver) == 1);
        CHECK(totals.failedReturns.get(receiver) == 1 && totals.failedReturns.get(server) == 1);
        CHECK(totals.unreturned.total() == 1 && totals.unreturned.get(receiver) == 1);
        CHECK(totals.returned.total() == 1 && totals.returned.get(receiver) == 1);
        CHECK(report.game(1)->points.total() == 6 && totals.lets == 2);
    }
}

void archivedPressure() {
    for (unsigned best : {1u, 3u}) {
        Fixture f({best});
        for (int i = 0; i < 10; ++i) f.point(left);
        auto saved = f.rules.lastRally();
        CHECK(f.point(left).gameWon);
        const auto call = archivedCue(saved);
        CHECK(call && call->gamePoint == left);
        CHECK(call->matchPoint == (best == 1 ? left : Player::None));
        saved.bestOf = 0;
        CHECK(!archivedCue(saved));
        saved.bestOf = 2;
        CHECK(!archivedCue(saved));
    }
}

void archivedEnds() {
    for (const auto p : {left, right}) {
        Fixture f({1, p, other(p)});
        f.point(p);
        auto wrong = f.rules.lastRally();
        wrong.changedEnds = true;
        wrong.after.nearEnd = p;
        CHECK(!archivedCue(wrong));
        for (int i = 0; i < 4; ++i) f.point(p);
        auto fifth = f.rules.lastRally();
        CHECK(fifth.changedEnds && archivedCue(fifth)->towelBreak);
        fifth.after.nearEnd = fifth.before.nearEnd;
        CHECK(!archivedCue(fifth));
        fifth.changedEnds = false;
        CHECK(!archivedCue(fifth));
        CHECK(f.land(true).call == Call::Let);
        const auto retry = archivedCue(f.rules.lastRally());
        CHECK(retry && !retry->towelBreak && retry->raiseHand);
    }
}

void corruptCall() {
    Fixture f({1});
    for (unsigned i = 0; i < 10; ++i) f.point(left);
    CHECK(f.land(true).call == Call::Let);
    auto replay = f.rules.lastRally();
    CHECK(archivedCue(replay)->raiseHand);
    ++replay.after.points.b;
    CHECK(!archivedCue(replay));
    replay = f.rules.lastRally();
    replay.after.server = other(f.server());
    CHECK(!archivedCue(replay));
    CHECK(f.point(left).matchWon);
    const auto final = f.rules.lastRally();
    CHECK(archivedCue(final)->first == left);
    for (int n = 0; n < 9; ++n) {
        auto bad = final;
        switch (n) {
        case 0: ++bad.after.games.a; break;
        case 1: ++bad.after.points.a; break;
        case 2: ++bad.before.points.b; break;
        case 3: bad.matchWon = false; break;
        case 4: bad.winner = right; break;
        case 5: bad.before.game = bad.after.game = 2; break;
        case 6: ++bad.before.games.b; break;
        case 7: bad.after.server = other(bad.after.server); break;
        case 8: bad.before.points.b = bad.after.points.b = 10; break;
        }
        CHECK(!archivedCue(bad));
    }
}

int main() {
    netEvidence();
    deuceNetReviews();
    reviewServiceOrder();
    reviewFrameEvents();
    forkedClip();
    reviewContactOrder();
    adjacentScores();
    reviewScoreTransition();
    archivedEnds();
    corruptCall();
    archivedPressure();
    firstReturns();
    deuceReviews();
    interruptedService();
    serviceEvidenceChecks();
    serviceReviews();
    reportRuns();
    reportExchanges();
    serviceReport();
    reportGames();
    practiceTotals();
    targets();
    measuredPlacements();
    clipIdentity();
    contactsInClip();
    finishingSequence();
    recentRallies();
    reviewWindow();
    timeouts();
    singleAward();
    playerView();
    replayTiming();
    volleys();
    calls();
    contactBatch();
    tossTracking();
    expedite();
    integration();
    service();
    rally();
    matchPlay();
    practice();
    std::printf("match: %d checks passed\n", checks);
}
