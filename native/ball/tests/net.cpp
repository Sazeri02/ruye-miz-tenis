// Synthetic trajectories. Speeds from the reference ledger are test inputs,
// not measurements of net materials or actual incidence angles.
#include "ball/ball.hpp"
#include "match/studio.hpp"
#include <cassert>
#include <cstdio>

namespace {
using namespace tt::ball;

double energy(const State& b) {
    return mass*(.5*dot(b.velocity,b.velocity) + radius*radius*dot(b.spin,b.spin)/3
                 + gravity*b.position.y);
}

void binding() {
    // The response should vary continuously across the stitched band. At
    // normal incidence no spin or sliding friction can mask energy loss.
    for (double sign : {-1.,1.}) for (double speed : {2.,5.2,17.33,30.}) {
        double previous = 0;
        for (int i=0; i<=150; ++i) {
            State b{{0,netY-(150-i)*.0001,sign*radius},{0,0,-sign*speed},{}};
            const auto r = advance(b);
            assert(!r.exhausted && r.count==1);
            const auto& c = r.contacts[0];
            const double e = sign*c.outgoing.z/speed;
            assert(e>=previous-1e-12 && (i==0 || e-previous<.0025));
            if (i==0) assert(std::abs(e-.12)<1e-12);
            if (i==150 && speed==2) assert(std::abs(e-.36)<1e-12);
            if (i==150 && speed>=17.33) assert(std::abs(e-.27)<1e-12);
            previous = e;
        }
    }
    // Across both ends of the compression curve a harder normal hit
    // returns a smaller fraction of its energy but still rebounds faster.
    double lastSpeed = 0., lastRatio = 1.;
    for (int i=1; i<=600; ++i) {
        const double speed = i*.05;
        State b{{0,netY,radius},{0,0,-speed},{}};
        const auto r = advance(b);
        assert(!r.exhausted && r.count==1);
        const double rebound = r.contacts[0].outgoing.z;
        assert(rebound>lastSpeed && rebound/speed<=lastRatio+1e-12);
        lastSpeed = rebound;
        lastRatio = rebound/speed;
    }
    // Sweep incidence and spin. Translation alone can increase at the
    // expense of rotation. Check the whole thin shell and gravity together.
    for (double side : {-1.,1.}) for (double spin : {-674.,0.,674.})
        for (int i=0; i<100; ++i) {
            const double y = radius*i/100;
            const double z = std::sqrt(radius*radius-y*y);
            State b{{0,netY+y,side*z},{2,0,-side*17.33},{side*spin,side*310,50}};
            const auto before = energy(b);
            const auto r = advance(b);
            assert(!r.exhausted && r.count==1 && r.contacts[0].kind==Impact::Tape);
            assert(energy(b)<before && dot(b.velocity,r.contacts[0].normal)>0);
        }
}

void slide() {
    // Spin pins the ball to the mesh as it crosses the tape's lower edge.
    for (double side : {-1.,1.}) for (double speed : {6.,10.,20.,30.}) {
        State b{{0,netY-.001,side*radius},{0,-speed,0},{side*700,0,0}};
        auto fine = b;
        const auto r = advance(b);
        assert(!r.exhausted && !r.count);
        for (int j=0; j<256; ++j) {
            const auto sub = advance(fine,{},fixedStep/256);
            assert(!sub.exhausted && !sub.count);
        }
        assert(norm(b.velocity-fine.velocity)<2e-4 && norm(b.spin-fine.spin)<.01);
    }
}

void cordTravel() {
    // With drag, spin decay and contact friction disabled, lift does
    // no work. Traverse the top both ways with and without a small
    // component across the tape, including a reversal of that motion.
    Model m{};
    m.air.drag = m.air.spinDecay = m.tape.friction = 0;
    for (double sign : {-1.,1.}) for (double speed : {2.,5.,10.})
        for (double spin : {-900.,400.}) for (double crossSpin : {0.,250.}) {
            State b{{0,netY+radius,0},{sign*speed,0,crossSpin ? .0001 : 0.},
                    {0,sign*crossSpin,sign*spin}};
            auto fine = b;
            const double before = energy(b);
            for (int i=0; i<5; ++i) {
                const auto r = advance(b,m);
                assert(!r.exhausted && !r.count && std::abs(energy(b)-before)<1e-10);
                for (int j=0; j<256; ++j) {
                    const auto s = advance(fine,m,fixedStep/256);
                    assert(!s.exhausted && !s.count);
                }
            }
            assert(norm(b.velocity-fine.velocity)<5e-5);
            if (crossSpin) assert(b.velocity.z<0);
        }
}

void tangencies() {
    Model vacuum{};
    vacuum.air.density = 0;
    // At t the vertical shot coordinate is at its apex and Z is zero.
    // Both the cord and the lateral rim have a known closest approach.
    for (double side : {-1.,1.}) for (double speed : {5.2,17.33,60.})
        for (bool end : {false,true}) for (double gap : {-1e-10,0.,1e-10})
        for (int i=1; i<=64; ++i) {
            const double t = fixedStep*i/64;
            const double y = end ? .85 : netY+radius+gap-gravity*t*t*.5;
            const State seed{{end ? netX+radius+gap : 0.,y,side*speed*t},
                             {0,end ? 0. : gravity*t,-side*speed},{}};
            const unsigned expected = gap<0;
            for (double dt : {t-1e-9,t,fixedStep}) {
                auto b = seed;
                const auto r = advance(b,vacuum,dt);
                assert(!r.exhausted && r.count==expected);
                if (expected) assert(r.contacts[0].kind==(end ? Impact::Net : Impact::Tape));
            }
            auto b = seed;
            const auto first = advance(b,vacuum,t*.25);
            const auto last = advance(b,vacuum,fixedStep-t*.25);
            assert(!first.exhausted && !last.exhausted && first.count+last.count==expected);
        }
}

void seam() {
    Model vacuum{};
    vacuum.air.density = 0;
    for (double side : {-1.,1.}) for (double speed : {.4,5.,17.33})
        for (double delta : {-1e-10,-1e-12,0.,1e-12,1e-10}) for (int i=1; i<128; ++i) {
            const double t = fixedStep*i/128;
            State b{{0,tableY+radius+5*t+.5*gravity*t*t,side*(radius+speed*(t+delta))},
                    {0,-5,-side*speed},{}};
            auto split = b;
            const auto r = advance(b,vacuum);
            assert(!r.exhausted && r.count==2);
            const auto& a = r.contacts[0];
            const auto& c = r.contacts[1];
            assert(a.kind==(delta<0 ? Impact::Net : Impact::Table));
            assert(c.kind!=a.kind && a.seconds<=c.seconds);
            if (!delta) assert(a.seconds==c.seconds);
            const auto before = advance(split,vacuum,t);
            const auto after = advance(split,vacuum,fixedStep-t);
            assert(!before.exhausted && !after.exhausted && before.count+after.count==2);
            assert(before.count && before.contacts[0].kind==a.kind);
            if (!delta) assert(before.count==2);
            assert(norm(split.velocity-b.velocity)<1e-8 && norm(split.spin-b.spin)<1e-6);
        }

    // The first impulse can remove the second approach. Never emit a
    // net touch solely because the original incoming paths coincided.
    for (double side : {-1.,1.}) {
        State b{{0,tableY+radius,side*radius},{0,-4,-side*.3},{side*150,0,0}};
        const auto r = advance(b,vacuum);
        assert(!r.exhausted && r.count==1 && r.contacts[0].kind==Impact::Table);
        assert(side*b.velocity.z>0);
    }
}

tt::match::Match afterFirstBounce(int server) {
    using namespace tt::match;
    const auto actor = static_cast<Player>(server);
    Match rules({5,actor});
    const Toss toss{220,true,true,true,true,true,true,true,true};
    assert(rules.apply({1,Action::TossBall,actor}).accepted());
    assert(rules.apply({96,Action::Strike,actor,toss}).accepted());
    assert(rules.apply({125,Action::TopBounce,actor}).accepted());
    return rules;
}

void sameTick() {
    using namespace tt::match;
    // A ball travelling back toward the net on the receiver's side can
    // touch it either before or after landing. Only the former is a let.
    for (int server : {0,1}) for (bool receiver : {false,true})
        for (double gap : {0.,.0005,.002}) {
            auto rules = afterFirstBounce(server);
            const int court = receiver ? 1-server : server;
            const double side = court ? -1. : 1.;
            tt::Snapshot s{};
            s.tick = 126;
            s.server = server;
            s.phase = tt::Phase::rally;
            s.ball = {{0,tableY+radius+(gap ? .001 : 0.),side*(radius+gap)},
                      {0,-3,-side*3},{}};
            tt::Events events{};
            assert(step(s,events) && events.count==2);
            const bool netFirst = gap==.0005;
            assert(events.items[0].kind==(netFirst ? tt::Kind::net : tt::Kind::table));
            assert(events.items[1].kind==(netFirst ? tt::Kind::table : tt::Kind::net));
            assert(events.items[0].side==court && events.items[1].side==court);
            assert(consumeContacts(rules,s,events).ok());
            assert(s.score[server]==0 && s.score[1-server]==(receiver ? 0 : 1) && s.server==server);
            if (receiver && !netFirst) {
                assert(events.count==2 && rules.phase()==Phase::Playable);
            } else {
                assert(events.count==3 && events.items[2].kind==(receiver ? tt::Kind::let : tt::Kind::point));
                assert(rules.lastRally().nets==static_cast<unsigned>(netFirst));
            }
        }
}

void service() {
    using namespace tt::match;
    // Start just after the server's first bounce. Only the subsequent
    // solver events may produce a let, bad serve or legal reception.
    for (int server : {0,1}) for (double height : {.86,.931,.94}) {
        auto rules = afterFirstBounce(server);
        const double side = server ? -1. : 1.;
        tt::Snapshot s{};
        s.server = server;
        s.phase = tt::Phase::rally;
        s.ball = {{0,height,side*.05},{0,0,-side*4},{}};
        int nets = 0, awards = 0;
        for (s.tick=126; s.tick<500 && rules.phase()==Phase::ReceiverBounce; ++s.tick) {
            tt::Events events{};
            assert(step(s,events));
            const int raw = events.count;
            assert(consumeContacts(rules,s,events).ok());
            for (int j=0; j<raw; ++j) {
                const auto& e = events.items[j];
                if (e.kind==tt::Kind::net) {
                    ++nets;
                    assert(e.side==server && s.score[0]+s.score[1]==0 && events.count==raw);
                }
            }
            awards += events.count-raw;
            if (events.count>raw) {
                assert(events.items[raw].kind==(height==.86 ? tt::Kind::point : tt::Kind::let));
                assert(events.items[raw].side==(height==.86 ? 1-server : server));
            }
        }
        assert(nets==(height<.94) && awards==(height<.94));
        assert(s.server==server && s.score[server]==0 && s.score[1-server]==(height==.86));
        if (height==.94) assert(rules.phase()==Phase::Playable);
        else assert(rules.lastRally().reason==(height==.86 ? Reason::BadServe : Reason::NetServe));
        std::printf("serve %d %.3f landing %u z=%.8f vz=%.8f score %d-%d\n",
                    server,height,s.tick-1,s.ball.position.z,s.ball.velocity.z,s.score[0],s.score[1]);
    }
}
}

int main() {
    binding();
    slide();
    cordTravel();
    tangencies();
    seam();
    sameTick();
    service();
    std::puts("Net response, sliding, grazing, event order and service rulings passed");
}
