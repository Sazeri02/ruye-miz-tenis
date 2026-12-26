#include "ball/calibration/height.hpp"
#include "ball/calibration/bounds.hpp"
#include "ball/calibration/margin.hpp"
#include <cassert>
#include <cstdio>

using namespace tt::ball;
using namespace tt::ball::calibration;

void checkBounds() {
    Model vacuum{};
    vacuum.air.density = 0;
    assert(!planeBounds({}).bounded);
    int compared = 0;
    for (double side : {-1.,1.}) for (double distance : {.65,1.15,1.7}) {
        for (double vz : {4.,6.,9.,14.}) for (double vy : {-1.,.5,2.5}) {
            for (double spin : {-550.,0.,550.}) {
                State s{{0,1.10,side*distance},{.5,vy,-side*vz},{spin,50,-80}};
                const double t = distance/vz;
                const double y = s.position.y+vy*t-gravity*t*t*.5;
                const auto ideal = planeBounds(s,vacuum.air);
                assert(ideal.bounded && ideal.earliest<=t && ideal.latest>=t &&
                       ideal.low<=y && ideal.high>=y && ideal.high-ideal.low<3e-9);
                const double fastest = distance/std::hypot(vy,vz);
                const double required = (netY+radius-s.position.y+gravity*fastest*fastest/2)/distance;
                assert(std::abs(ideal.slopeFloor-std::clamp(required,0.,1.))<3e-9);
                const auto bound = planeBounds(s);
                if (!bound.bounded) continue;
                // Independent fine free-flight trace. Stop at the lower
                // edge of the bound's domain, ignoring mesh collisions.
                constexpr double dt = fixedStep/32;
                for (int j=0; j<6000; ++j) {
                    const auto next = flight(s,dt);
                    if (next.position.y<tableY) break;
                    if (next.position.z*side<=0) {
                        const double u = s.position.z/(s.position.z-next.position.z);
                        const double time = (j+u)*dt;
                        const double height = s.position.y+u*(next.position.y-s.position.y);
                        assert(time>=bound.earliest && time<=bound.latest);
                        assert(height>=bound.low && height<=bound.high);
                        const double x = s.position.x+u*(next.position.x-s.position.x);
                        assert(std::abs(x)<=bound.maxAbsX);
                        if (height>=netY+radius && vy>=0) assert(vy/vz>=bound.slopeFloor);
                        ++compared;
                        break;
                    }
                    s = next;
                }
            }
        }
    }
    assert(compared>=140);
    std::printf("Plane bounds 216 vacuum fixtures, %d airborne crossings\n",compared);
}

int main() {
    checkBounds();
    assert(std::abs(chordClearance({0,1,-1},{0,1,1})-(1-netY-radius))<1e-12);
    assert(chordClearance({0,.8,-1},{0,.9,1})==-radius);
    const double diagonal = chordClearance({0,netY,-.1},{0,netY+.1,0});
    assert(std::abs(diagonal-(.1/std::sqrt(2.)-radius))<1e-12);
    Model ideal{};
    ideal.air.density = 0;
    const State arc{{0,1.1,-1.2},{0,0,8},{}};
    for (double dt : {0.,.0001,.002,fixedStep}) {
        const auto landing = margin(arc,dt,ideal);
        const double t = std::sqrt(2*(1.1-tableY-radius)/gravity);
        assert(landing.target && std::abs(landing.seconds-t)<1e-10);
        assert(std::abs(landing.edgeGap-(halfLength+1.2-8*t))<1e-9);
        assert(std::abs(landing.descent-gravity*t)<1e-9);
    }
    const State start{{0,.86,-1.48},{.3,.35,5.9},{100,0,0}};
    const auto floor = planeBounds(start);
    const auto sample = search(start);
    assert(sample.valid && floor.bounded);
    assert(sample.nominal.count>0 && sample.common.count<=sample.nominal.count);
    const auto earliest = elevated(start,sample.nominal.first);
    assert(std::abs(norm(start.velocity)-norm(earliest.velocity))<1e-12);
    assert(earliest.velocity.x==start.velocity.x && norm(start.spin-earliest.spin)==0);
    assert(earliest.velocity.y/earliest.velocity.z>floor.slopeFloor);
    Grid g;
    for (int q : {0,1,3,6,7}) g.record(q);
    assert(g.first==0 && g.last==7 && g.runs==3 && g.count==5);
    assert(!search({}).valid);
    std::printf("Grid launch first %d count %d common %d\n",
                sample.nominal.first,sample.nominal.count,sample.common.count);
    Model vacuum{};
    vacuum.air.density = 0;
    for (double sign : {-1.,1.}) {
        const State b{{0,tableY+radius,.45*sign},{0,1.4,2.5*sign},{}};
        const auto shortBall = receive(b,vacuum);
        assert(shortBall.carry==Carry::doubleBounce);
        const double seconds = 2*b.velocity.y/gravity;
        assert(std::abs(shortBall.next.seconds-seconds)<1e-10);
        const auto centre = .45+2.5*seconds;
        assert(std::abs(shortBall.next.centre.z*sign-centre)<1e-9);
        auto longBall = b;
        longBall.velocity.z *= 2;
        const auto crossing = receive(longBall,vacuum);
        assert(shortBall.line.seconds<0 && crossing.carry==Carry::longBall);
        const double t = (halfLength-.45)/5;
        const double expectedY = tableY+radius+1.4*t-.5*gravity*t*t;
        assert(std::abs(crossing.line.seconds-t)<1e-11);
        assert(std::abs(crossing.line.height-expectedY)<1e-10);
        assert(std::abs(crossing.line.tickHeight-expectedY)>.001);
        std::array<Model,5> models{};
        models.fill(vacuum);
        assert(std::abs(crossing.line.vertical-(1.4-gravity*t))<1e-10);
        assert(timing(b,.02,models).label()==Height::unknown);
        assert(timing(longBall,t+.001,models).label()==Height::unknown);
        const auto band = timing(longBall,.020,models);
        assert(band.label()==Height::low);
        for (int j=-20; j<=20; ++j) {
            const double time = t+j*.001;
            const double h = tableY+radius+1.4*time-.5*gravity*time*time;
            assert(h>=band.lower && h<=band.upper);
        }
        auto close = longBall;
        close.position.y += netY+radius-expectedY+.002;
        assert(timing(close,fixedStep/2,models).label()==Height::high);
        assert(timing(close,.020,models).label()==Height::ambiguous);
        auto past = longBall;
        past.position.z = sign*(halfLength+.005);
        assert(receive(past).line.seconds<0);
        auto back = b;
        back.velocity.z *= -1;
        assert(receive(back,vacuum).carry==Carry::net);
        back.velocity.y = 3;
        assert(receive(back,vacuum).carry==Carry::crossedBack);
        assert(receive(b).carry==Carry::doubleBounce);
        assert(receive(longBall).carry==Carry::longBall);
        std::printf("Receiving half %g, second bounce %.9f s at %.9f m\n",
                    sign,shortBall.next.seconds,shortBall.next.centre.z);
    }
    assert(receive({}).carry==Carry::invalid);
}
