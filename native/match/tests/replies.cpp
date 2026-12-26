// Follow both the receive and the server's reply to an actual award.
// Sample the neutral trigger used by the engine rally test, then vary
// command timing. A contact alone does not imply a correct return.
#include "engine/engine.hpp"
#include "match/review.hpp"
#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>

using namespace tt;
#define REQUIRE(x) do { if (!(x)) { \
    std::fprintf(stderr, "seed %u swing %u tick %u failed line %d: %s\n", \
                 seed, swing, state.tick, __LINE__, #x); std::abort(); } } while (0)

struct Results {
    unsigned landedReceive{}, raw{}, struck{}, landed{}, missed{}, calls{};
    unsigned beforeInput{}, afterInput{}, withoutInput{};
    unsigned obstructed{};
    unsigned net{}, ownCourt{}, away{}, other{};
    unsigned added{}, changed{}, identical{}, lost{};
    unsigned first = UINT32_MAX, last = 0;
};

struct Reply {
    unsigned tick{};
    Vec3 velocity{};
    bool sameAs(const Reply& other) const {
        return tick == other.tick && velocity.x == other.velocity.x &&
               velocity.y == other.velocity.y && velocity.z == other.velocity.z;
    }
};

// The first two profiles reproduce the engine's fixed .55 trigger.
// The others use a keyboard tap with no aim or spin modifier. The JS
// fixture derives its commands independently from the real bindings.
struct Profile { const char* name; double power, spin; };
constexpr Profile profiles[] = {
    {"neutral", .55, 0}, {"short", .55, 0}, {"KeyJ", .85 * .28, .26},
    {"KeyK", .8 * .28, .82}, {"KeyU", .42 * .28, -.04}, {"KeyL", .52 * .28, -.72},
    {"KeyI", .28, .08}
};

Reply play(unsigned seed, unsigned swing, Results& row, Reply idle, bool trace, unsigned profile) {
    Snapshot state{};
    engine::Components world;
    engine::initialize(state, world, seed);
    REQUIRE(state.server == 0);
    bool touched = false;
    Reply reply;
    unsigned landing = 0;
    auto& third = reply.tick;
    for (unsigned tick = 1; tick <= 8 * Hz; ++tick) {
        InputCommand command{};
        command.serve = tick == 1;
        command.power = profile < 2 ? .55 : 0;
        if (profile && command.serve) {
            command.aimZ = .88;
            command.power = .76 * (.28 - .88 * .25 * .28);
        }
        command.swing = tick == swing;
        if (command.swing) {
            command.power = profiles[profile].power;
            command.spin = profiles[profile].spin;
        }
        Events events{};
        REQUIRE(engine::tick(state, world, command, events));
        REQUIRE(state.tick == tick);
        for (int i = 0; i < events.count; ++i) {
            const auto& e = events.items[i];
            if (e.kind == Kind::paddle && e.side == 0 && swing && tick >= swing) touched = true;
        }
        const auto& r = world.rules.lastRally();
        const auto& active = r.end == state.tick ? r : world.rules.currentRally();
        if (!third && active.strokes >= 3) {
            REQUIRE(active.firstReturnBounce && *active.firstReturnBounce <= tick);
            REQUIRE(active.lastStrike == tick);
            bool blade = false;
            for (int i = 0; i < events.count; ++i) {
                const auto& e = events.items[i];
                blade |= e.kind == Kind::paddle && e.side == 0;
            }
            REQUIRE(blade);
            third = tick;
            reply.velocity = state.ball.velocity;
        }
        if (!landing && active.returns >= 2) {
            REQUIRE(third && active.lastBounce == tick);
            landing = tick;
        }
        if (r.end != state.tick) continue;
        REQUIRE(match::rulingMatches(r, state, events));
        ++row.calls;
        if (r.call == match::Call::Point) {
            // Compare the same seed without a swing. The command
            // cannot change any stroke that already happened.
            if (swing) {
                if ((third && third < swing) || (idle.tick && idle.tick < swing))
                    REQUIRE(reply.sameAs(idle));
                if (third && !idle.tick) ++row.added;
                if (!third && idle.tick) ++row.lost;
                if (third && idle.tick) {
                    if (reply.sameAs(idle)) ++row.identical;
                    else ++row.changed;
                }
            }
            row.raw += touched;
            REQUIRE(bool(third) == (r.strokes >= 3));
            if (third) {
                ++row.struck;
                if (!swing) ++row.withoutInput;
                else if (third < swing) ++row.beforeInput;
                else {
                    REQUIRE(touched);
                    ++row.afterInput;
                }
            }
            row.landed += r.returns >= 2;
            if (third && !landing) {
                if (r.reason == match::Reason::BadReturn) {
                    REQUIRE(r.winner == match::Player::B && r.strokes == 3 && r.returns == 1);
                    if (r.lastNet && *r.lastNet >= third) ++row.net;
                    else if (r.lastBounce == r.end) ++row.ownCourt;
                    else ++row.away;
                } else ++row.other;
            }
            if (r.firstReturnBounce) {
                const auto bounce = static_cast<unsigned>(*r.firstReturnBounce);
                ++row.landedReceive;
                row.first = std::min(row.first, bounce);
                row.last = std::max(row.last, bounce);
            }
            if (r.reason == match::Reason::Obstruction && r.strokes == 2) {
                REQUIRE(r.winner == match::Player::B && !r.firstReturnBounce && !third);
                REQUIRE(r.firstReturnStrike && r.receiverBounce);
                ++row.obstructed;
            }
            if (r.returns == 1 && r.reason == match::Reason::NoReturn) {
                REQUIRE(r.winner == match::Player::B && r.strokes == 2);
                ++row.missed;
            }
        }
        if (trace) {
            std::printf("reply %u %u %u %u %u %u %u %u %u %u %u %u %u\n", profile, seed, swing,
                        unsigned(r.serviceStrike.value_or(0)), unsigned(r.serverBounce.value_or(0)),
                        unsigned(r.receiverBounce.value_or(0)), unsigned(r.firstReturnStrike.value_or(0)),
                        unsigned(r.firstReturnBounce.value_or(0)), third, landing, state.tick, unsigned(r.winner),
                        unsigned(r.reason == match::Reason::Obstruction && r.strokes == 2));
        }
        return reply;
    }
    REQUIRE(false);
}

int main(int argc, char** argv) {
    const bool keys = argc == 2 && std::strcmp(argv[1], "--keyboard") == 0;
    const bool trace = keys || (argc == 2 && std::strcmp(argv[1], "--trace") == 0);
    if (argc > 1 && !trace) return 2;
    for (unsigned profile = keys ? 2 : 0; profile < (keys ? std::size(profiles) : 2); ++profile) {
        Reply idle[64]{};
        for (unsigned swing : {0, 395, 370, 380, 390, 400, 410, 420, 430, 440, 450,
                               460, 470, 480, 490, 500, 510, 520, 530, 540}) {
            if (!profile && swing > 450) continue;
            if (keys && (swing == 370 || swing == 395)) continue;
            Results row;
            for (unsigned i = 0; i < 64; ++i) {
                const auto result = play(2 * i, swing, row, idle[i], trace, profile);
                if (!swing) idle[i] = result;
            }
            if (row.struck != row.landed + row.net + row.ownCourt + row.away + row.other)
                return 1;
            std::printf("%s command=%u calls=%u received=%u touches=%u approved=%u landed=%u "
                        "misses=%u bounce=%u..%u earlier=%u on_or_after=%u no_input=%u "
                        "added=%u changed=%u same=%u lost=%u obstructed=%u "
                        "net=%u own=%u away=%u other=%u\n",
                        profiles[profile].name, swing, row.calls, row.landedReceive, row.raw,
                        row.struck, row.landed, row.missed, row.landedReceive ? row.first : 0, row.last,
                        row.beforeInput, row.afterInput, row.withoutInput,
                        row.added, row.changed, row.identical, row.lost, row.obstructed,
                        row.net, row.ownCourt, row.away, row.other);
        }
    }
}
