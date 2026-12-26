// Offline diagnosis of a ball trapped between the table and a descending
// blade. Reproduce a single tick without needing the historical AI policy.
// Inputs are synthetic engine states, never video observations.
#include "ball/ball.hpp"
#include "engine/engine.hpp"
#include <cassert>
#include <cstdio>
#include <string_view>

namespace {
using namespace tt;
struct Trap {
    int seed, side;
    BallState ball;
    PlayerState start, end;
};

// Main 956c56e + opponent 5e761b6. Near pilot seeded with 881 * seed.
// Club, club, club, club, advanced, advanced, elite. Only the paddle
// position and quaternion matter to the swept contact query.
constexpr Trap examples[]{
    {19,0,
        {{0.73389644221,0.78419931444,1.3784289197},{1.1617177148,1.6103631781,4.5164263115},{-28.158395953,39.619452291,-42.075007061}},
        {{},{0.73389644221,0.876,1.4044289197},{0.66470819084,0.7380578314,-0.045773850379,-0.10648198514}},
        {{},{0.73389644221,0.87162385043,1.3936607238},{0.68053266618,0.7234283285,-0.047507361059,-0.106159288}}},
    {95,0,
        {{0.29404247116,0.78331089722,1.1403097122},{1.2069586307,-1.7461743522,5.4601323351},{-83.560654718,18.443590696,31.974436783}},
        {{},{0.29404247116,0.876,1.1663097122},{0.72406749916,0.681468361,-0.06034265839,-0.087669226058}},
        {{},{0.29404247116,0.87161247607,1.1550638309},{0.72477745729,0.68066786444,-0.059902382986,-0.088321006716}}},
    {117,0,
        {{0.28055866226,0.78062712688,1.1016754304},{1.152761914,1.5885439694,4.4582643649},{-21.344151559,25.430553553,-7.2740327691}},
        {{},{0.28055866226,0.876,1.1276754304},{0.72518838116,0.68252933271,-0.046722616296,-0.077926368739}},
        {{},{0.28055866226,0.87125955324,1.11668736},{0.72590059118,0.68172716469,-0.046225092751,-0.078610720941}}},
    {176,1,
        {{-0.16253557011,0.78016229496,-1.1181947491},{-1.6258101088,-1.8016614654,-5.0001627927},{-73.538736071,44.687263422,29.912555497}},
        {{},{-0.16253557011,0.876,-1.1441947491},{0.055620589388,0.083359996931,0.72477009365,0.68166397315}},
        {{},{-0.16253557011,0.87160049956,-1.1331574987},{0.055175424283,0.084011070276,0.72542304092,0.68092527073}}},
    {159,1,
        {{-0.62562445053,0.7821618812,-0.85379893768},{-0.67574633833,-2.3928696846,-0.96199800115},{-52.401086891,5.6379793767,36.296893037}},
        {{},{-0.62562445053,0.876,-0.87741213718},{0.027828422288,0.10925660535,0.72418692113,0.68032483151}},
        {{},{-0.62562445053,0.87165209364,-0.8654142006},{0.027357068783,0.10993842273,0.72471655297,0.6796698109}}},
    {173,1,
        {{-0.054711563157,0.78082426435,-1.1878978478},{-0.90968178481,-1.796007029,-5.0950549922},{-63.939184433,28.688096304,19.398590379}},
        {{},{-0.054711563157,0.876,-1.2138978478},{0.048030637681,0.075972383381,0.72554719974,0.68227744778}},
        {{},{-0.054711563157,0.87163675453,-1.2034872422},{0.047580905015,0.076610577832,0.7261880783,0.68155539157}}},
    {39,1,
        {{0.29092415683,0.78052944775,-1.2344982755},{1.3331946701,1.6708395041,-3.7642625155},{-124.64563053,-44.320276879,-47.218076235}},
        {{},{0.29092415683,0.876,-1.2604982755},{0.0098819777763,0.042730497128,0.7280424533,0.68412764695}},
        {{},{0.29092415683,0.87146311369,-1.24874571},{0.0093656847507,0.043351033483,0.72862734503,0.68347286992}}},
};

struct Outcome {
    bool accepted;
    int paddle{}, table{};
    bool alternating{true};
};

Outcome replay(const Trap& sample, double lift, double speed=0) {
    Snapshot start{};
    engine::reset(start,sample.seed);
    start.phase = Phase::rally;
    start.ball = sample.ball;
    start.players[sample.side] = sample.start;
    start.players[sample.side].paddle.y += lift;
    auto end = start;
    ++end.tick;
    end.players[sample.side] = sample.end;
    end.players[sample.side].paddle.y += lift+speed*Dt;
    Events events{};
    Outcome out{engine::contacts(start,end,events)};
    for (int i=0; i<events.count; ++i) {
        const auto kind = events.items[i].kind;
        out.alternating &= !i || events.items[i-1].kind!=kind;
        out.paddle += kind==Kind::paddle;
        out.table += kind==Kind::table;
    }
    if (out.accepted) {
        assert(ball::detail::valid(end.ball));
        assert(engine::valid_events(events,end.tick));
    }
    return out;
}
}

int main(int argc, char** argv) {
    const bool strict = argc==2 && std::string_view(argv[1])=="--strict";
    if (argc!=1 && !strict) return 2;
    int contacts = 0, rejected = 0, alternating = 0;
    int stalls[3]{}, hits[3]{}, unknown[3]{};
    for (const auto& sample : examples) {
        auto b = sample.ball;
        const auto free = tt::ball::advance(b);
        assert(!free.exhausted && free.count<=1);
        contacts += free.count;
        const auto original = replay(sample,0);
        rejected += !original.accepted;
        alternating += !original.accepted && original.alternating && original.paddle==8 && original.table==8;
        // Sample 0–10 mm of uniform blade lift on a quarter-mm grid.
        // Separately change only the final height, equivalent to adding
        // 0, 0.5 or 1 m/s to the vertical translation during this tick.
        // These are isolated path perturbations, not player commands.
        for (int v=0; v<3; ++v) for (int i=0; i<=40; ++i) {
            const auto test = replay(sample,i*.00025,v*.5);
            stalls[v] += !test.accepted;
            hits[v] += test.accepted && test.paddle>0;
            unknown[v] += !test.accepted && !(test.alternating && test.table==8 && test.paddle==8);
        }
        // Translate both endpoints far enough to isolate the table.
        const auto control = replay(sample,.08);
        assert(control.accepted && !control.paddle && control.table==int(free.count));
        std::printf("Seed %d accepted %d blade %d table %d isolated %u\n",sample.seed,
                    original.accepted,original.paddle,original.table,free.count);
    }
    std::printf("Isolated contacts %d, coupled rejections %d, eight pairs %d\n",
                contacts,rejected,alternating);
    for (int i=0; i<3; ++i)
        std::printf("Added %.1f m/s, %zu paths, rejected %d, other failures %d, accepted blade %d\n",
                    .5*i,std::size(examples)*41,stalls[i],unknown[i],hits[i]);
    // Keep the historical failure visible. Future engine fixes may accept
    // these frames without requiring a change to the saved motions.
    return strict && (rejected || stalls[0] || stalls[1] || stalls[2]) ? 1 : 0;
}
