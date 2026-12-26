#include "engine/engine.hpp"
#include <algorithm>
#include <cassert>
#include <cmath>
#include <cstdio>

using namespace tt;

int main() {
#ifdef TT_ENGINE_MATCH
    // Simulation data from the seven rejected ticks on 956c56e + AI
    // 5e761b6. Save only contact geometry, keeping these probes stable
    // across later AI, stance and serve changes. The opposite blade is
    // out of reach of all seven paths.
    struct Frame {
        unsigned tick;
        int side;
        BallState ball;
        Vec3 from;
        Quat start;
        Vec3 to;
        Quat finish;
    };
    const Frame cases[] = {
        {47613, 0,
         {{0.73389644221131312,0.78419931444380486,1.3784289197359652},
         {1.1617177148005549,1.6103631780658494,4.5164263115164367},
         {-28.15839595257496,39.619452291094142,-42.075007061404335}},
         {0.73389644221131312,0.876,1.4044289197359652},
         {0.66470819083984078,0.73805783140065828,-0.04577385037940164,-0.10648198514315621},
         {0.73389644221131312,0.87162385042508439,1.393660723761635},
         {0.68053266617990704,0.72342832850149552,-0.047507361059311366,-0.10615928800052993}},
        {35213, 0,
         {{0.2940424711604876,0.78331089721644298,1.1403097121637906},
         {1.2069586307313971,-1.7461743521825885,5.4601323351270246},
         {-83.560654718397146,18.443590696463289,31.974436783379595}},
         {0.2940424711604876,0.876,1.1663097121637906},
         {0.72406749915851376,0.68146836099937469,-0.06034265838973972,-0.087669226058069594},
         {0.2940424711604876,0.87161247607072201,1.1550638308571621},
         {0.72477745729126652,0.68066786444475125,-0.059902382985644223,-0.088321006715668976}},
        {49476, 0,
         {{0.28055866225870069,0.78062712687636715,1.1016754303652028},
         {1.1527619139634406,1.5885439693711687,4.458264364866956},
         {-21.344151559182681,25.430553553394503,-7.2740327690984605}},
         {0.28055866225870074,0.876,1.1276754303652028},
         {0.72518838115788897,0.6825293327141202,-0.046722616296042782,-0.077926368739155774},
         {0.28055866225870074,0.87125955324371662,1.1166873600088536},
         {0.72590059118021155,0.68172716469094607,-0.046225092751348812,-0.078610720940544832}},
        {23497, 1,
         {{-0.16253557010764186,0.78016229495804945,-1.1181947491301405},
         {-1.6258101087950569,-1.801661465399566,-5.0001627927090952},
         {-73.538736071279189,44.687263422223602,29.912555496579653}},
         {-0.16253557010764186,0.876,-1.1441947491301405},
         {0.055620589387746958,0.083359996931077901,0.72477009365278555,0.6816639731527131},
         {-0.16253557010764186,0.87160049956043562,-1.1331574986833639},
         {0.055175424283112881,0.084011070275962982,0.72542304092255649,0.6809252707345621}},
        {51138, 1,
         {{-0.62562445052955917,0.78216188120157126,-0.85379893767998871},
         {-0.67574633832986475,-2.3928696845796087,-0.96199800114983591},
         {-52.401086890592616,5.6379793766543216,36.2968930369464}},
         {-0.62562445052955917,0.876,-0.87741213718221844},
         {0.027828422288125987,0.10925660534803405,0.72418692112822436,0.68032483150889067},
         {-0.62562445052955917,0.87165209363897644,-0.8654142005969212},
         {0.027357068782865084,0.10993842272616661,0.72471655297219062,0.67966981089658396}},
        {92458, 1,
         {{-0.054711563157292496,0.78082426435421759,-1.1878978478478763},
         {-0.90968178481283257,-1.7960070290433736,-5.0950549921988637},
         {-63.939184432531313,28.688096304337918,19.39859037883641}},
         {-0.054711563157292503,0.876,-1.2138978478478764},
         {0.048030637681424002,0.07597238338050423,0.72554719974196724,0.68227744778351795},
         {-0.054711563157292489,0.8716367545326551,-1.2034872421912723},
         {0.047580905014871187,0.076610577832303323,0.72618807829911836,0.68155539157019362}},
        {51187, 1,
         {{0.29092415683423783,0.78052944775219602,-1.2344982754665903},
         {1.3331946700699606,1.6708395041311863,-3.7642625155456777},
         {-124.6456305289225,-44.320276879426594,-47.218076234556179}},
         {0.29092415683423783,0.876,-1.2604982754665901},
         {0.0098819777763492142,0.042730497127824153,0.7280424532985319,0.68412764695303163},
         {0.29092415683423783,0.87146311368544893,-1.2487457099758872},
         {0.0093656847507480236,0.043351033483114032,0.72862734502917359,0.68347286992303724}},
    };
    for (int k : {0, 1, 2, 3}) {
        Snapshot a{};
        a.phase = Phase::rally;
        a.ball.position = {0,1,1};
        auto b = a;
        ++b.tick;
        if (k == 0) b.ball.spin.x = NAN;
        if (k == 1) b.ball.position.y = INFINITY;
        if (k == 2) b.players[1].rotation.w = NAN;
        if (k == 3) b.ball.velocity.x = 1e300;
        Events events{};
        assert(!engine::contacts(a, b, events) && !events.count);
    }
    for (const auto& f : cases) {
        Snapshot a{};
        a.phase = Phase::rally;
        a.tick = f.tick-1;
        a.ball = f.ball;
        a.players[f.side].paddle = f.from;
        a.players[f.side].rotation = f.start;
        a.players[1-f.side].paddle.y = 3;
        auto b = a;
        b.tick = f.tick;
        b.players[f.side].paddle = f.to;
        b.players[f.side].rotation = f.finish;
        // Direct adapter users may have an existing packet. Partial
        // contact sequences cannot consume its slots on rejection.
        for (int n : {14, 15, 16}) {
            auto candidate = b;
            Events full{};
            full.count = n;
            full.items[n-1] = {f.tick, Kind::serve, 0, {}, 2.2};
            assert(!engine::contacts(a, candidate, full));
            assert(full.count == n && full.items[n-1].kind == Kind::serve);
            assert(candidate.ball.position.y == b.ball.position.y);
            assert(candidate.ball.velocity.y == b.ball.velocity.y);
            assert(candidate.ball.spin.x == b.ball.spin.x);
        }
        auto replay = b;
        Events events{}, again{};
        engine::PaddleApproach incoming;
        assert(engine::contacts(a, b, events, &incoming));
        assert(engine::valid(b) && engine::valid_events(events, b.tick));
        assert(engine::contacts(a, replay, again));
        assert(events.count == again.count);
        auto same = [](Vec3 x, Vec3 y) {return x.x == y.x && x.y == y.y && x.z == y.z;};
        assert(same(b.ball.position, replay.ball.position));
        assert(same(b.ball.velocity, replay.ball.velocity));
        assert(same(b.ball.spin, replay.ball.spin));
        Vec3 lastTable{};
        int hits = 0, table = 0;
        for (int n = 0; n < events.count; ++n) {
            const auto& e = events.items[n];
            const auto& r = again.items[n];
            assert(e.kind == r.kind && e.side == r.side && e.speed == r.speed);
            assert(same(e.position, r.position));
            if (e.kind == Kind::paddle) {
                assert(e.side == f.side && std::isfinite(incoming.velocity[n].y));
                ++hits;
            }
            if (e.kind == Kind::table) {
                ++table;
                lastTable = e.position;
            }
        }
        std::printf("tick %u events %d blade %d table %d y %.9f end (%.9f %.9f)\n",
                    f.tick, events.count, hits, table, b.ball.position.y,
                    b.ball.position.x, b.ball.position.z);
        assert(hits && table && events.count <= 13);
        // Truncating a tick at the trapped contact would lose between
        // 0.35 and 7.04 mm of horizontal motion in these seven cases.
        const auto p = b.ball.position;
        assert(std::hypot(p.x-lastTable.x, p.z-lastTable.z) > .0003);
        // A rounded end line can support the centre below 780 mm.
        const double dz = std::max(0., std::abs(p.z)-1.37);
        assert(std::hypot(p.y-.76, dz) >= .02-1e-7);
    }
#endif
}
