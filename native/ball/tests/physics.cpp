#include "ball/ball.hpp"
#include "ball/trajectory.hpp"
#include "backhand.hpp"
#include "rebound.hpp"
#include <cassert>
#include <cstdio>

namespace {
using namespace tt::ball;
bool close(double a, double b, double epsilon = 1e-9) { return std::abs(a-b) < epsilon; }

void flightTests() {
    Air vacuum{};
    vacuum.density = 0;
    State b{{0,3,0},{-1,3,20},{50,-20,0}};
    for (int i=0; i<120; ++i) b = flight(b,tt::Dt,vacuum);
    assert(close(b.position.z,10));
    assert(close(b.position.y,4.5-gravity/8));
    assert(close(b.velocity.y,3-gravity/2));
    assert(close(b.spin.x,50*std::exp(-vacuum.spinDecay/2)));
    const auto top = flight({{}, {0,0,16}, {400,0,0}},0.01);
    const auto back = flight({{}, {0,0,16}, {-400,0,0}},0.01);
    const auto side = flight({{}, {0,0,16}, {0,400,0}},0.01);
    assert(top.velocity.y < -0.1 && back.velocity.y > 0);
    assert(side.velocity.x > 0 && side.velocity.z < 16);
}

void drop() {
    tt::Snapshot s{};
    s.ball.position = {0,tableY+radius+0.30,0.6};
    double peak = 0;
    int bounces = 0;
    for (s.tick=1; s.tick<=120; ++s.tick) {
        tt::Events events{};
        assert(step(s,events));
        if (events.count) {
            const auto& e = events.items[0];
            assert(e.tick == s.tick && e.kind == tt::Kind::table && e.side == 0);
            assert(close(e.position.y,tableY+radius,1e-7));
            ++bounces;
        }
        if (bounces) peak = std::max(peak, s.ball.position.y-tableY-radius);
    }
    std::printf("30 cm drop, apex %.8f m\n",peak);
    assert(bounces == 1 && close(peak,0.23,0.00005));
}

void contacts() {
    for (double sign : {-1.,1.}) {
        State b{{0,0.85,sign*0.05},{0,0,-sign*60},{}};
        tt::Events stream{};
        stream.count = 1;
        stream.items[0].kind = tt::Kind::serve;
        assert(step(b,7,stream));
        assert(stream.count == 2 && stream.items[0].kind == tt::Kind::serve);
        assert(stream.items[1].kind == tt::Kind::net && b.velocity.z*sign > 0);
        assert(b.position.z*sign > radius);
    }
    State tableShot{{0,0.88,-0.6},{0,-70,0},{}};
    auto hits = advance(tableShot);
    assert(hits.count == 1 && hits.contacts[0].seconds < tt::Dt/2);
    assert(tableShot.velocity.y > 50 && tableShot.position.y > tableY+radius);

    State around{{netX+0.021,0.85,-0.05},{0,0,40},{}};
    State clear{{0,netY+0.021,-0.05},{0,0,40},{}};
    State tape{{0,netY+0.018,-0.05},{0,0,40},{}};
    assert(advance(around).count == 0 && advance(clear).count == 0);
    auto clip = advance(tape);
    assert(clip.count == 1 && clip.contacts[0].kind == Impact::Tape);
    assert(tape.velocity.y > 0 && tape.velocity.z > 0);

    State rim{{halfWidth+0.01,0.79,-0.6},{0,-5,0},{}};
    State wide{{halfWidth+0.021,0.79,-0.6},{0,-5,0},{}};
    assert(advance(rim).count == 1 && rim.velocity.x > 0);
    assert(advance(wide).count == 0);
}

void slip() {
    State top{{0,0.781,0.5},{0,-4,6},{500,0,0}};
    State back = top;
    back.spin.x = -500;
    assert(advance(top).count == 1 && advance(back).count == 1);
    assert(top.velocity.z > 6 && top.spin.x < 500);
    assert(back.velocity.z < 6 && back.spin.x > -500);
}

void highSpeedTiming() {
    Model vacuum{};
    vacuum.air.density = 0;
    double worst = 0;
    for (int i=0; i<2048; ++i) {
        const double distance = 1e-7 + 0.08*i/2048;
        State b{{0,0.85,-radius-distance},{0,0,60},{}};
        const auto r = advance(b,vacuum);
        assert(!r.exhausted && r.count == 1);
        worst = std::max(worst,std::abs(distance/60-r.contacts[0].seconds));
    }
    std::printf("Worst net timing error %.4g s\n",worst);
    assert(worst < 1e-14);
}

void plasticBall() {
    // Inaba et al. (2017), published plastic-ball simulation examples.
    // Input/output speeds in km/h. Positive spin is topspin for +Z travel.
    struct Shot { double speed, down, rps, forward, up; };
    constexpr Shot cases[] = {{21,8,-60,16.3,7.7}, {77,28,60,61.2,23.5},
                              {42,24,100,43.4,20.7}, {42,24,170,51.9,20.7}};
    double sum = 0;
    for (const auto& shot : cases) {
        State b{{0,tableY+radius,0.6},{0,-shot.down/3.6,shot.speed/3.6},
                {shot.rps*6.283185307179586,0,0}};
        const auto r = advance(b);
        assert(r.count == 1 && !r.exhausted);
        const auto v = r.contacts[0].outgoing*3.6;
        const auto dy = v.y-shot.up;
        const auto dz = v.z-shot.forward;
        assert(std::abs(dy)<0.5 && std::abs(dz)<0.5);
        sum += dy*dy+dz*dz;
    }
    const double rms = std::sqrt(sum/8);
    std::printf("Plastic rebound component RMS %.6f km/h\n",rms);
    assert(rms < 0.21);
}

void transaction() {
    tt::Snapshot s{};
    s.ball = {{0,0.7801,0.0201},{0,-5,-5},{}};
    const auto original = s.ball;
    tt::Events stream{};
    assert(tt::ball::system(s,{},stream)); // waiting for serve
    assert(norm(original.position-s.ball.position) == 0);
    s.phase = tt::Phase::rally;
    stream.count = 15;
    assert(!tt::ball::system(s,{},stream));
    assert(stream.count == 15 && norm(original.position-s.ball.position) == 0);
    stream.count = 14;
    assert(tt::ball::system(s,{},stream) && stream.count == 16);
    assert(stream.items[14].kind != stream.items[15].kind);
    assert(!step(s.ball,1,stream,0));
    assert(!step(s.ball,1,stream,tt::Dt*2));
    stream = {};
    s.ball.spin.y = std::numeric_limits<double>::quiet_NaN();
    assert(!step(s,stream) && !stream.count);
    assert(predictFirst(s.ball,1).outcome == Outcome::failure);
    Trajectory invalid(s.ball,1);
    State output{};
    assert(!invalid.sample(0,output) && output.position.y == 0);
}

void sampleTimes() {
    State b{{-0.35,1.03,1.6},{2.2,1.1,-13},{-230,40,0}};
    Trajectory sparse(b,75), dense(b,75);
    const auto p = predictFirst(b,75);
    assert(p.outcome == Outcome::contact && p.first.kind == Impact::Table);
    assert(predictFirst(b,59).outcome == Outcome::horizon);
    double worst = 0;
    int crossings = 0;
    for (unsigned tick=0; tick<75; ++tick) {
        State before = b;
        const auto r = advance(b);
        State observed{};
        if (r.count) {
            auto hit = r.contacts[0];
            auto seconds = tick*tt::Dt+hit.seconds;
            assert(seconds == p.first.seconds);
            assert(dense.sample(seconds,observed));
            worst = std::max(worst,norm(observed.position-hit.centre));
            assert(norm(observed.velocity-hit.outgoing)<1e-8);
            const auto linear = before.position+(b.position-before.position)*(hit.seconds/tt::Dt);
            assert(norm(linear-hit.centre) > 0.005);
            ++crossings;
        } else {
            assert(dense.sample((tick+0.37)*tt::Dt,observed));
        }
        assert(dense.sample((tick+1)*tt::Dt,observed));
        assert(norm(observed.position-b.position) == 0);
        if (tick%7==0 || tick==74) {
            State other{};
            assert(sparse.sample((tick+1)*tt::Dt,other));
            assert(norm(other.position-observed.position) == 0);
        }
    }
    assert(crossings == 1 && worst < 1e-10);
    assert(!sparse.sample(std::numeric_limits<double>::quiet_NaN(),b));
    assert(!sparse.sample(0,b) && !sparse.sample(76*tt::Dt,b));
    assert(sparse.sample(75*tt::Dt,b));
    std::printf("Sub-tick centre error %.4g m\n",worst);
}

void splitAtImpact() {
    double worst = 0;
    unsigned count = 0;
    for (int i=0; i<1024; ++i) {
        const double gap = 0.0001+0.035*i/1024;
        State initial{{0,tableY+radius+gap,0.6},{2,-12,-8},{160,-80,25}};
        if (i%2) {
            initial.position = {0,netY+0.012,radius+gap};
            initial.velocity = {2,-1,-18};
        }
        auto full = initial;
        const auto r = advance(full);
        assert(r.count == 1 && !r.exhausted);
        const auto& hit = r.contacts[0];
        auto prefix = initial;
        const auto before = advance(prefix,{},hit.seconds-1e-8);
        assert(!before.count);
        prefix = initial;
        const auto at = advance(prefix,{},hit.seconds);
        assert(at.count == 1 && at.contacts[0].kind == hit.kind);
        assert(norm(prefix.position-hit.centre)<1e-10);
        worst = std::max(worst,norm(prefix.velocity-hit.outgoing));
        const auto after = advance(prefix,{},tt::Dt-hit.seconds);
        assert(!after.count && !after.exhausted);
        assert(norm(prefix.position-full.position)<1e-9);
        ++count;
    }
    std::printf("Impact prefix checks %u, worst velocity difference %.4g m/s\n",count,worst);
    assert(worst < 1e-7);
}

void sustainedPressure() {
    // Reproductions from an oblique, spinning net/table corner sweep.
    const State seeds[] = {
        {{-0.0962629723,0.7851241388,0.0212230274},
         {-10.0417396059,-5.9683723506,-5.0931614920},
         {-550.3068840976,-429.0590864490,-103.2161755250}},
        {{-0.3424930542,0.7875451817,0.0200779263},
         {2.8380931975,-3.9470192602,-4.7870509727},
         {-206.2860817243,181.6136710916,-159.3754298465}}
    };
    unsigned rejected = 0;
    for (const auto& seed : seeds) {
        for (double mirror : {-1.,1.}) {
            auto b = seed;
            b.position.z *= mirror;
            b.velocity.z *= mirror;
            b.spin.x *= mirror;
            b.spin.y *= mirror;
            for (int i=0; i<100; ++i) {
                auto r = advance(b);
                if (r.exhausted) { ++rejected; break; }
                const double vertical = std::max(0.,b.position.y-netY);
                if (std::abs(b.position.x)<netX && b.position.y>=tableY)
                    assert(std::hypot(vertical,b.position.z) >= radius-1e-8);
            }
        }
    }
    std::printf("Aborted mesh and tape trajectories %u / 4\n",rejected);
    assert(rejected == 0);
}

double mechanicalEnergy(const State& b) {
    const double translation = 0.5*dot(b.velocity,b.velocity);
    const double rotation = radius*radius*dot(b.spin,b.spin)/3;
    return mass*(translation+rotation+gravity*b.position.y);
}

void splitPressure() {
    // On the third touch this shot sticks to the net with less than 6 us
    // remaining in a 1/16 tick interval. Contact must persist across splits.
    const State initial{{0.373658117,0.785202541,0.027187846},
                        {2.913230716,-7.215159317,-10.481539218},
                        {-1085.723456,459.130929,-256.874848}};
    const Impact kinds[]{Impact::Net,Impact::Table,Impact::Net};
    auto reference = initial;
    assert(advance(reference).count == 3);
    double worst = 0;
    for (int n=1; n<=128; n*=2) {
        State b = initial;
        unsigned count = 0;
        for (int i=0; i<n; ++i) {
            const double before = mechanicalEnergy(b);
            const auto r = advance(b,{},tt::Dt/n);
            assert(!r.exhausted && mechanicalEnergy(b) <= before+1e-11);
            for (unsigned j=0; j<r.count; ++j) {
                assert(count<3 && r.contacts[j].kind == kinds[count]);
                ++count;
            }
        }
        assert(count == 3);
        worst = std::max(worst,norm(b.position-reference.position));
    }
    std::printf("Split contact count 3, peak position delta %.4g m\n",worst);
    assert(worst<1e-5);
}

void rimRelease() {
    // With no drag or friction, the ball remains level until its centre
    // crosses the edge. At 10 m/s the rim curves away faster than gravity.
    Model vacuum{};
    vacuum.air.density = 0;
    vacuum.table.friction = vacuum.table.slipSlope = 0;
    double worst = 0, split = 0;
    for (bool lateral : {false,true}) for (double sign : {-1.,1.}) {
        for (int i=1; i<=64; ++i) {
            const double flat = fixedStep*i/65, falling = fixedStep-flat;
            State b = lateral
                ? State{{sign*(halfWidth-10*flat),tableY+radius,.5},{sign*10,0,0},{}}
                : State{{0,tableY+radius,sign*(halfLength-10*flat)},{0,0,sign*10},{}};
            auto fine = b;
            const auto r = advance(b,vacuum);
            assert(!r.exhausted && !r.count);
            for (int j=0; j<16; ++j) {
                const auto sub = advance(fine,vacuum,fixedStep/16);
                assert(!sub.exhausted && !sub.count);
            }
            worst = std::max(worst,std::abs(b.velocity.y+gravity*falling));
            split = std::max(split,norm(b.velocity-fine.velocity));
            assert(std::abs(b.position.y-(tableY+radius-gravity*falling*falling/2))<1e-10);
        }
    }
    std::printf("Rim release 256 cases, peak analytic %.4g split %.4g m/s\n",worst,split);
    assert(worst<1e-9 && split<1e-9);
}

void grazingRelease() {
    Model m{};
    m.air.density = 0;
    m.table.friction = m.table.slipSlope = 0;
    m.tape.friction = m.tape.slipSlope = 0;
    int count = 0;
    double peak = 0;
    for (double sign : {-1.,1.}) for (int surface=0; surface<3; ++surface) {
        const bool side = surface==0, tape = surface==2;
        const Vector axis = side ? Vector{sign,0,0} : Vector{0,0,sign};
        const Vector up{0,1,0};
        const Vector base = tape ? Vector{0,netY,0} :
            side ? Vector{sign*halfWidth,tableY,.5} : Vector{0,tableY,sign*halfLength};
        const auto n = axis*.6+up*.8;
        const auto t = axis*.8-up*.6;
        for (double along : {0.,5.}) for (double speed : {.1,.3,.4,.5,2.,10.}) {
            State b{base+n*radius,t*speed-n*.02+cross(axis,up)*along,{}};
            const auto r = advance(b,m);
            assert(!r.exhausted && r.count==1);
            const auto& c = r.contacts[0];
            assert(c.kind==(tape ? Impact::Tape : Impact::Table));
            const bool free = speed*speed/radius>.8*gravity;
            const double expected = free ? .02*(tape ? m.tape : m.table).restitution : 0;
            peak = std::max(peak,std::abs(dot(c.outgoing,n)-expected));
            ++count;
        }
    }
    std::printf("Grazing rim release %d cases, peak restitution error %.4g m/s\n",count,peak);
    assert(peak<1e-10);
}

void nearEdgeRebound() {
    Model m{};
    m.air.density = 0;
    m.table.friction = m.table.slipSlope = 0;
    double error = 0, split = 0;
    unsigned trials = 0;
    for (double speed : {2.,5.,10.}) for (double inward : {.005,.02,.03}) {
        const double up = inward*m.table.restitution;
        const double airborne = 2*up/gravity;
        for (bool side : {false,true}) for (double sign : {-1.,1.})
            for (double phase : {.01,.1,.5,.9}) {
                const double d = speed*airborne*phase;
                State b = side ?
                    State{{sign*(halfWidth-d),tableY+radius,.3},{sign*speed,-inward,0},{}} :
                    State{{0,tableY+radius,sign*(halfLength-d)},{0,-inward,sign*speed},{}};
                auto fine = b;
                const auto r = advance(b,m);
                assert(r.count==1 && !r.exhausted);
                int count = 0;
                for (int i=0; i<13; ++i) {
                    const auto q = advance(fine,m,fixedStep/13);
                    assert(!q.exhausted);
                    count += q.count;
                }
                assert(count==1);
                error = std::max(error,std::abs(b.velocity.y-(up-gravity*fixedStep)));
                split = std::max(split,norm(b.velocity-fine.velocity));
                ++trials;
            }
    }
    std::printf("Near-edge escape %u trials, peak analytic %.4g split %.4g m/s\n",trials,error,split);
    assert(error<1e-10 && split<1e-10);
}

void spunEscape() {
    int airborne = 0, suppressed = 0;
    double peak = 0;
    for (double speed : {2.,4.,8.,12.,16.,20.})
        for (double spin : {-700.,-350.,0.,350.,700.})
            for (double inward : {.005,.01,.02,.03})
                for (double fraction : {.1,.3,.5,.7,.9}) {
                    const double distance = speed*2*inward*Model{}.table.restitution/gravity*fraction;
                    State b{{0,tableY+radius,halfLength-distance},{0,-inward,speed},{spin,0,0}};
                    // Isolate the settling decision from the friction law.
                    auto free = b;
                    detail::resolve(free,{0,1,0},Model{}.table);
                    const double expected = free.velocity.y;
                    for (int j=0; j<512 && free.position.z<halfLength &&
                         free.position.y>=tableY+radius; ++j)
                        free = flight(free,fixedStep/256);
                    if (free.position.y<=tableY+radius+1e-6 || free.position.z<halfLength) continue;
                    ++airborne;
                    const auto r = advance(b);
                    assert(!r.exhausted && r.count>0);
                    const double observed = r.contacts[0].outgoing.y;
                    if (observed<1e-6) ++suppressed;
                    peak = std::max(peak,std::abs(expected-observed));
                }
    std::printf("Spun departure %d clear, %d suppressed, peak %.4g m/s\n",airborne,suppressed,peak);
    assert(airborne>=400 && !suppressed && peak<1e-12);
}

void rimPhases() {
    int samples = 0;
    double peakPosition = 0, peakVelocity = 0;
    for (double v : {.3,.45,.5,1.,2.,5.,10.,20.})
    for (double spin : {-700.,0.,700.})
    for (double down : {.001,.01,.02,.032,.034,.05})
    for (double d : {.00001,.0001,.001,.005,.01,.015,.017,.019,.02,.025,.035,.05,.07,.09})
    for (double phase : {0.,.00005,.00025,.0005,.0015,.0021,.0035}) {
        // Generate nearby launch states. No assumption of RK reversibility.
        const State contact{{0,tableY+radius,halfLength-d},{0,-down,v},{spin,0,0}};
        auto b = flight(contact,-phase);
        if (b.position.y<tableY+radius) continue;
        auto split = b;
        const auto r = advance(b);
        assert(!r.exhausted);
        unsigned count = 0;
        for (int j=0; j<23; ++j) {
            const auto q = advance(split,{},fixedStep/23);
            assert(!q.exhausted);
            for (unsigned k=0; k<q.count; ++k) {
                assert(count<r.count && r.contacts[count].kind==q.contacts[k].kind);
                ++count;
            }
        }
        assert(count==r.count);
        peakPosition = std::max(peakPosition,norm(split.position-b.position));
        peakVelocity = std::max(peakVelocity,norm(split.velocity-b.velocity));
        ++samples;
    }
    std::printf("Rim phases %d trials, peak deltas %.5g m %.5g m/s\n",samples,peakPosition,peakVelocity);
    assert(samples>11000 && peakPosition<2e-5 && peakVelocity<.001);
}

void curvedNetEntry() {
    double worst = 0;
    int early = 0, late = 0;
    for (double z : {-1.,1.}) for (double x : {-1.,0.,1.}) {
        for (double d : {.0005,.001,.0015,.002}) {
            State b{{x*(netX+d),x ? .85 : netY+d,z*(radius-1e-6)},
                    {-6*x,x ? 0. : -6.,z*.005},{x ? 0. : z*700,-x*z*700,0}};
            auto fine = b;
            const auto r = advance(b);
            assert(!r.exhausted && r.count==1);
            const auto& event = r.contacts[0];
            const bool clip = d<=.001;
            assert(event.kind==(clip && !x ? Impact::Tape : Impact::Net));
            assert(std::abs(event.normal.z)<=(clip ? .99999999 : 1.));
            assert((event.seconds<.0002)==clip);
            if (clip) ++early;
            else ++late;
            int count = 0;
            for (int j=0; j<128; ++j) {
                const auto sub = advance(fine,{},fixedStep/128);
                assert(!sub.exhausted);
                for (unsigned k=0; k<sub.count; ++k) {
                    assert(event.kind==sub.contacts[k].kind);
                    assert(norm(event.outgoing-sub.contacts[k].outgoing)<1e-6);
                    const double time = j*fixedStep/128+sub.contacts[k].seconds;
                    worst = std::max(worst,std::abs(time-event.seconds));
                    ++count;
                }
            }
            // Late contacts slide under sustained mesh pressure, while
            // early clips exit into free flight after one impulse.
            assert(count==1 && norm(fine.velocity-b.velocity)<(clip ? 1e-6 : 1e-5));
        }
    }
    std::printf("Curved net entry %d early and %d late, max split %.4g s\n",early,late,worst);
    assert(worst<1e-10);
}

void risingEntry() {
    Model vacuum{};
    vacuum.air.density = 0;
    double peak = 0;
    int early = 0, late = 0;
    constexpr double vy = .015, below = 2e-6;
    for (double v : {8.,10.,16.}) for (double enter : {.00005,.0001,.00015,.0002}) {
        // Analytic vacuum path in the radial/vertical section.
        // Squared distance is strictly convex until crossing the line.
        const auto h = [&](double t) {return radius-below+t*(vy-.5*gravity*t);};
        double lo = 0, hi = enter;
        for (int i=0; i<52; ++i) {
            const auto t = .5*(lo+hi);
            if (h(t)*(vy-gravity*t)<v*v*(enter-t)) lo = t;
            else hi = t;
        }
        const auto intersects = [&](double t) {
            return std::hypot(v*(enter-t),h(t))<radius;
        };
        const bool rim = intersects(hi);
        if (rim) {
            lo = 0;
            for (int i=0; i<52; ++i) {
                const double mid = .5*(lo+hi);
                if (intersects(mid)) hi = mid;
                else lo = mid;
            }
        }
        const double time = rim ? hi : (vy+std::sqrt(vy*vy-2*gravity*below))/gravity;
        for (int kind=0; kind<3; ++kind) for (double sign : {-1.,1.}) {
            const Vector axis = kind==0 ? Vector{sign,0,0} : kind==1 ? Vector{0,0,sign}
                                                        : Vector{sign*std::sqrt(.5),0,std::sqrt(.5)};
            const Vector base = kind==0 ? Vector{sign*halfWidth,tableY,.5}
                              : kind==1 ? Vector{0,tableY,sign*halfLength}
                                        : Vector{sign*halfWidth,tableY,halfLength};
            State b{base+axis*(v*enter)+Vector{0,h(0),0},Vector{0,vy,0}-axis*v,{}};
            const auto r = advance(b,vacuum);
            assert(!r.exhausted && r.count && r.contacts[0].kind==Impact::Table);
            peak = std::max(peak,std::abs(r.contacts[0].seconds-time));
            if (rim) ++early;
            else ++late;
        }
    }
    std::printf("Rising entry %d early and %d late, max error %.4g s\n",early,late,peak);
    assert(early>0 && late>0 && peak<1e-10);
}

void slidingDistance() {
    // Under constant Coulomb friction the centre decelerates uniformly
    // until slip reaches zero. Stay safely inside the sliding interval.
    Model m{};
    m.air.density = m.air.spinDecay = 0;
    const Vector origin{0,tableY+radius,.5};
    double worst = 0;
    for (const double angle : {0.,.25,.9,1.6,2.2,3.4,4.7,5.9}) {
        const Vector direction{std::cos(angle),0,std::sin(angle)};
        for (int parts : {1,3,8}) {
            State b{origin,direction,{}};
            for (int i=0; i<24*parts; ++i) {
                const auto r = advance(b,m,fixedStep/parts);
                assert(!r.exhausted && !r.count);
                const double time = (i+1)*fixedStep/parts;
                const double distance = time*(1-.5*gravity*m.table.friction*time);
                worst = std::max(worst,norm(b.position-origin-direction*distance));
            }
        }
    }
    std::printf("Sliding centre error %.4g m\n",worst);
    assert(worst<1e-12);
}

void slidingMesh() {
    // Side spin maintains mesh pressure. The cases start with
    // positive or zero slip along the direction of travel.
    double peak = 0;
    for (double side : {-1.,1.}) for (double sign : {-1.,1.})
        for (double spin : {310.,600.}) {
            auto run = [&](int parts) {
                State b{{-.3*sign,.876,side*radius},{12*sign,0,0},
                        {0,spin*sign*side,150*sign}};
                for (int i=0; i<12*parts; ++i) {
                    const auto before = mechanicalEnergy(b);
                    const auto r = advance(b,{},fixedStep/parts);
                    assert(!r.count && !r.exhausted);
                    assert(std::abs(b.position.z-side*radius)<1e-10);
                    assert(mechanicalEnergy(b)<=before+1e-12);
                }
                return b;
            };
            const auto actual = run(1), reference = run(256);
            peak = std::max(peak,norm(actual.position-reference.position));
        }
    std::printf("Sliding mesh position difference %.4g m\n",peak);
    assert(peak<2e-5);
}

void lateralPressure(bool joint) {
    // Compare 50 ms of sustained side-spin pressure against a finer
    // integration. Vary slip on each face independently.
    double worst = 0, speedError = 0, spinError = 0;
    for (double speed : {2.,5.,7.,9.,11.})
        for (double yaw : {.3,.6,1.,1.2}) for (double roll : {-.5,0.,.5}) {
            auto run = [&](int parts) {
                State b{{-.4,joint ? tableY+radius : .87,radius},{speed,0,0},
                        {0,yaw*speed/radius,roll*speed/radius}};
                for (int j=0; j<12*parts; ++j) {
                    const auto r = advance(b,{},fixedStep/parts);
                    assert(!r.count && !r.exhausted);
                    assert(std::abs(b.position.z-radius)<1e-10);
                    if (joint) assert(detail::seam(b));
                }
                return b;
            };
            const auto coarse = run(1), fine = run(256);
            worst = std::max(worst,norm(coarse.position-fine.position));
            speedError = std::max(speedError,norm(coarse.velocity-fine.velocity));
            spinError = std::max(spinError,norm(coarse.spin-fine.spin));
        }
    std::printf("Lateral %s %.4g m %.4g m/s %.4g rad/s\n",
                joint ? "seam" : "mesh",worst,speedError,spinError);
    assert(worst<(joint ? 2e-6 : 1e-5));
    assert(speedError<3e-4 && spinError<.02);
}

void rollingThreshold() {
    Model model{};
    model.air.density = model.air.spinDecay = 0;
    double worst = 0;
    for (int i=0; i<128; ++i) for (double sign : {-1.,1.}) {
        const double slip = sign*(i+.5)*.002;
        const double transition = std::abs(slip)/(2.5*gravity*model.table.friction);
        const double duration = 24*fixedStep;
        assert(transition<duration);
        // A thin shell removes 40% of signed slip from translation.
        // Integrate the deceleration only up to onset of rolling.
        const double expected = .8*duration-.4*slip*(duration-.5*transition);
        for (int parts : {1,3,8}) {
            State b{{0,tableY+radius,.5},{.8,0,0},{0,0,(slip-.8)/radius}};
            for (int j=0; j<24*parts; ++j) {
                const auto r = advance(b,model,fixedStep/parts);
                assert(!r.count && !r.exhausted);
            }
            assert(std::abs(b.velocity.x+radius*b.spin.z)<1e-12);
            worst = std::max(worst,std::abs(b.position.x-expected));
        }
    }
    std::printf("Rolling threshold error %.4g m\n",worst);
    assert(worst<1e-12);
}

void changingSlip() {
    // Near rolling, the travel component of slip reverses within one tick.
    const State start{{0,.78,.45},{5.485264843,0,13.81534050},
                      {684.710895,301.338572,-276.766970}};
    auto run = [&](int divisions) {
        State b = start;
        for (int i=0; i<divisions; ++i) {
            const auto before = mechanicalEnergy(b);
            const auto r = advance(b,{},fixedStep/divisions);
            assert(!r.exhausted && !r.count);
            assert(mechanicalEnergy(b)<=before+1e-12);
        }
        return b;
    };
    const auto regular = run(1), reference = run(1024);
    const double speed = norm(regular.velocity-reference.velocity);
    const double spin = norm(regular.spin-reference.spin);
    std::printf("Rolling transition speed %.4g m/s spin %.4g rad/s\n",speed,spin);
    assert(speed<3e-4 && spin<.025);
}

void recapture() {
    // The first shot lifts under backspin, then returns to the table
    // before leaving its width. The second briefly separates from the net.
    const State tableLift{{.74441460908438684,.78,.45},{22.103281629,0,-14.044203959},
                          {-944.746073962,539.350263088,757.273165069}};
    const State netLift{{0,.86,radius},{16,0,.006},{0,600,0}};
    for (auto seed : {tableLift,netLift}) {
        auto time = [&](int n) {
            auto b = seed;
            double first = -1;
            for (int j=0; j<n; ++j) {
                auto r = advance(b,{},fixedStep/n);
                assert(!r.exhausted);
                if (r.count) {
                    assert(r.count==1 && first<0);
                    assert(r.contacts[0].kind==(seed.position.z==radius ? Impact::Net : Impact::Table));
                    first = j*(fixedStep/n)+r.contacts[0].seconds;
                }
            }
            assert(first>0 && first<fixedStep/4);
            return first;
        };
        const auto fine = time(256);
        double worst = 0;
        for (int n=1; n<=128; n*=2)
            worst = std::max(worst,std::abs(time(n)-fine));
        std::printf("Recapture %.8g s peak split error %.4g s\n",fine,worst);
        assert(worst<2e-8);
    }
}

void curvedSupport() {
    Model m{};
    m.air.density = 0;
    m.table.friction = m.table.slipSlope = m.tape.friction = 0;
    double worst = 0;
    double peakSpeedError = 0;
    for (double u : {.01,.05,.1,.2,.3,.4,.44,.45}) for (double sign : {-1.,1.}) {
        for (State b : {
            State{{sign*halfWidth,tableY+radius,.45},{sign*u,0,.35},{}},
            State{{0,tableY+radius,sign*halfLength},{.35,0,sign*u},{}},
            State{{0,netY+radius,0},{.35,0,sign*u},{}}
        }) {
            const bool lateral = b.position.x!=0;
            const double energy = mechanicalEnergy(b);
            for (int tick=0; tick<60; ++tick) {
                const auto r = advance(b,m);
                assert(!r.exhausted && !r.count);
                worst = std::max(worst,std::abs(mechanicalEnergy(b)-energy)/mass);
                if (b.velocity.y<-.6) break;
            }
            assert(b.velocity.y<-.6);
            // At release v^2/R = g cos(theta). Energy conservation gives
            // v^2 = u^2 + 2gR(1-cos(theta)) in the cross-section.
            const double gR = gravity*radius;
            const double cosine = (2+u*u/gR)/3;
            const double horizontal = cosine>=1 ? u : cosine*std::sqrt(gR*cosine);
            const double actual = sign*(lateral ? b.velocity.x : b.velocity.z);
            peakSpeedError = std::max(peakSpeedError,std::abs(actual-horizontal));
        }
    }
    std::printf("Curved support peak specific energy drift %.4g J/kg\n",worst);
    assert(worst<1e-10);
    std::printf("Rim release peak horizontal error %.4g m/s\n",peakSpeedError);
    assert(peakSpeedError<5e-7);
}

void seamPressure() {
    // Sample joint support and arrivals at either face, including both
    // signs of mesh pressure. Use identical integer inputs on Wasm.
    std::uint32_t sequence = 817;
    auto sample = [&](double limit) {
        sequence = sequence*1664525u + 1013904223u;
        return limit*(sequence/2147483648.-1);
    };
    unsigned aborted = 0, changed = 0;
    double peak = 0;
    for (int i=0; i<4096; ++i) {
        const double side = i%2 ? 1. : -1.;
        const State start{{sample(.4),tableY+radius,side*radius},
                          {sample(18),i%3==1 ? sample(.03) : 0,i%3==2 ? sample(.03) : 0},
                          {sample(1100),sample(900),sample(900)}};
        auto run = [&](int n, State& b) {
            unsigned count = 0;
            for (int j=0; j<n; ++j) {
                const auto r = advance(b,{},fixedStep/n);
                if (r.exhausted) { ++aborted; break; }
                count += r.count;
                assert(b.position.y>=tableY+radius-1e-8 && side*b.position.z>=radius-1e-8);
                assert(mechanicalEnergy(b)<=mechanicalEnergy(start)+1e-10);
            }
            return count;
        };
        auto a = start, b = start;
        const auto one = run(1,a), many = run(31,b);
        changed += one!=many;
        peak = std::max(peak,norm(a.velocity-b.velocity));
    }
    std::printf("Seam 4096 seeds, aborted %u event differences %u peak %.5g m/s\n",
                aborted,changed,peak);
    assert(!aborted && !changed && peak<.002);

    // An outward turn of the net acceleration formerly converted a
    // residual closing speed of 1.3e-23 m/s into a fresh net event.
    const State lift{{-.1234297313072466,.78,.02},{17.511596234411364,0,0},
                     {386.2033821320847,.9755337339416883,717.67102306457832}};
    for (int n : {1,7,16,31,61,128}) {
        auto b = lift;
        for (int k=0; k<n; ++k) {
            const auto r = advance(b,{},fixedStep/n);
            assert(!r.count && !r.exhausted);
        }
        assert(b.position.y>tableY+radius && b.position.z>radius);
    }
}

void settle() {
    State rest{{0,tableY+radius,0.5},{},{}};
    State dropped{{0,tableY+radius+0.30,0.5},{},{}};
    State tape{{0,netY+radius,0},{},{}};
    unsigned count = 0;
    for (int i=0; i<2400; ++i) {
        auto r = advance(dropped);
        count += r.count;
        assert(!r.exhausted && (i < 1200 || !r.count));
        assert(advance(rest).count == 0 && advance(tape).count == 0);
    }
    assert(close(rest.position.y,tableY+radius) && close(tape.position.y,netY+radius));
    assert(dropped.velocity.y == 0 && close(dropped.position.y,tableY+radius));
    std::printf("10 s drop settled after %u impacts\n",count);
    State rolling{{0,tableY+radius,0.5},{0,0,2},{}};
    for (int i=0; i<240; ++i) assert(!advance(rolling).exhausted);
    assert(rolling.position.z > halfLength && rolling.position.y < tableY);
}

State rally() {
    tt::Snapshot s{};
    s.ball = {{-0.35,1.03,1.6},{2.2,1.1,-13},{-230,40,0}};
    unsigned bounces = 0;
    for (s.tick=1; s.tick<=75; ++s.tick) {
        tt::Events stream{};
        assert(step(s,stream));
        for (int i=0; i<stream.count; ++i) {
            auto& e = stream.items[i];
            assert(e.kind == tt::Kind::table && e.side == 1);
            ++bounces;
        }
    }
    assert(bounces == 1);
    return s.ball;
}
}

int main() {
    flightTests();
    drop();
    rebound::uniformDrop();
    contacts();
    slip();
    rebound::spinTransfer();
    plasticBall();
    transaction();
    highSpeedTiming();
    sampleTimes();
    backhand::evaluate();
    splitAtImpact();
    sustainedPressure();
    splitPressure();
    rimRelease();
    grazingRelease();
    nearEdgeRebound();
    spunEscape();
    rimPhases();
    risingEntry();
    rebound::upperEdge();
    rebound::tangencies();
    rebound::spinRecapture();
    rebound::cornerEntry();
    curvedNetEntry();
    slidingDistance();
    slidingMesh();
    lateralPressure(true);
    lateralPressure(false);
    rollingThreshold();
    changingSlip();
    recapture();
    curvedSupport();
    rebound::rimPressure();
    seamPressure();
    settle();
    const auto a = rally(), b = rally();
    assert(norm(a.position-b.position) == 0 && norm(a.velocity-b.velocity) == 0);
    std::printf("Rally endpoint %.9f %.9f %.9f\n",a.position.x,a.position.y,a.position.z);
}
