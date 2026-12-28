#include "paddle/paddle.hpp"
#include "centre.hpp"
#include <cmath>
#include <cstdio>
#include <cstdlib>

namespace {
using namespace tt;
using namespace tt::paddle;
int checks{};
void require(bool ok, int line) {
    ++checks;
    if (!ok) {
        std::fprintf(stderr,"contact test failed on line %d\n",line);
        std::exit(1);
    }
}
#define CHECK(expr) require((expr),__LINE__)
bool near(double a, double b, double eps = 1e-8) { return std::abs(a-b)<eps; }
Quat turnY(double angle) { return {0,std::sin(angle/2),0,std::cos(angle/2)}; }

void fastCrossing() {
    PlayerState still;
    BallState ball{{0,0,.09},{0,0,-55}};
    const auto hit = sweep(ball,still,still);
    CHECK(hit.hit && hit.surface==Surface::Front);
    CHECK(near(hit.time,.064/55,2e-10));
    CHECK(near(hit.outgoing.velocity.z,centre::rebound(55)));
    CHECK(near(hit.outgoing.position.z,.026));
    CHECK(near(hit.outgoing.spin.x,0));
    CHECK(!sweep(hit.outgoing,still,still).hit);
    ball.position.z = -.09;
    ball.velocity.z = 55;
    const auto back = sweep(ball,still,still);
    CHECK(back.hit && back.surface==Surface::Back && back.normal.z<0);
    CHECK(near(back.outgoing.velocity.z,-centre::rebound(55)));
    ball.position = {.12,0,-.09};
    CHECK(!sweep(ball,still,still).hit);
    ball.position = {.074,.073,-.09};
    CHECK(!sweep(ball,still,still).hit); // outside ellipse, inside enlarged box
}

void brushAndSpin() {
    PlayerState a,b;
    BallState ball{{0,0,.05},{0,0,-10}};
    Equipment fixed;
    fixed.front = inverted;
    b.paddle.y = 5*Dt;
    const auto brush = sweep(ball,a,b,Dt,fixed);
    CHECK(brush.hit);
    CHECK(near(brush.outgoing.velocity.y,2));
    CHECK(near(brush.outgoing.spin.x,150));
    CHECK(near(brush.outgoing.velocity.y+brush.outgoing.spin.x*.02,5));
    const auto loop = sweep(ball,a,b);
    const double gain = centre::gain(10,5);
    CHECK(loop.hit && gain>1 && near(loop.outgoing.spin.x,150*gain));
    CHECK(near(loop.outgoing.velocity.y,2*gain));
    b.paddle.y = -5*Dt;
    CHECK(near(sweep(ball,a,b,Dt,fixed).outgoing.spin.x,-150));
    CHECK(near(sweep(ball,a,b).outgoing.spin.x,-150*gain));
    b.paddle = {};
    ball.spin.x = 250;
    const auto block = sweep(ball,a,b,Dt,fixed);
    CHECK(near(block.outgoing.velocity.y,-2));
    CHECK(near(block.outgoing.spin.x,100));
    const auto matchBlock = sweep(ball,a,b);
    CHECK(matchBlock.hit && near(matchBlock.outgoing.spin.x,250-150*gain));
    CHECK(near(matchBlock.outgoing.velocity.y,-2*gain));
    Equipment lowGrip;
    lowGrip.front = antiSpin;
    const auto anti = sweep(ball,a,b,Dt,lowGrip);
    CHECK(anti.outgoing.spin.x>block.outgoing.spin.x);
    CHECK(anti.outgoing.velocity.z<block.outgoing.velocity.z);
    ball.spin.x = 2000;
    const auto slide = sweep(ball,a,b,Dt,lowGrip);
    CHECK(near(std::abs(slide.impulse.y),slide.impulse.z*antiSpin.friction));
}

void movingBlade() {
    PlayerState a,b;
    BallState ball{{0,0,.045}};
    b.paddle.z = 8*Dt;
    const auto push = sweep(ball,a,b);
    CHECK(push.hit && near(push.time,.019/8));
    CHECK(near(push.outgoing.velocity.z,8+centre::rebound(8)));
    b.paddle = {};
    ball.position = {-.06,0,.032};
    b.rotation = turnY(.24);
    const auto turn = sweep(ball,a,b);
    CHECK(turn.hit && turn.time>0 && turn.time<Dt);
    CHECK(near(turn.surfaceVelocity.z,-turn.point.x*.24/Dt));
    CHECK(near(turn.surfaceVelocity.x, turn.point.z*.24/Dt));
    b.rotation.y *= -1;
    b.rotation.w *= -1;
    CHECK(near(sweep(ball,a,b).time,turn.time));
}

void perimeter() {
    PlayerState p;
    const auto edge = sweep({{.120,0,0},{-30,0,0}},p,p);
    CHECK(edge.hit && edge.surface==Surface::Edge);
    CHECK(near(edge.time,.025/30));
    CHECK(near(edge.normal.x,1));
    const auto corner = sweep({{.087,0,.05},{0,0,-10}},p,p);
    CHECK(corner.hit);
    CHECK(near(corner.normal.x,.6,1e-7) && near(corner.normal.z,.8,1e-7));
    CHECK(near(corner.time,.0028));
    CHECK(!sweep({{.11,0,.026},{-40,0,0}},p,p).hit);
    CHECK(!sweep({{0,0,.025},{0,0,1}},p,p).hit);
    CHECK(sweep({{0,0,.025},{0,0,-1}},p,p).time==0);
    CHECK(sweep({{0,0,.026+Dt},{0,0,-1}},p,p).hit);
}

void integration() {
    Snapshot sim;
    sim.tick = 73;
    sim.players[0].paddle = {.1,1.0,1.5};
    sim.players[0].rotation = {0,1,0,0};
    sim.ball = {{.1,1.0,1.43},{0,0,16}};
    const auto hit = sweep(sim.ball,sim.players[0],sim.players[0]);
    CHECK(hit.hit && hit.surface==Surface::Front);
    const auto event = apply(sim.ball,hit,0,sim.tick);
    CHECK(event.kind==Kind::paddle && event.side==0 && event.tick==73);
    CHECK(near(event.position.z,1.494) && near(event.speed,centre::rebound(16)));
    sim.ball.position.z += sim.ball.velocity.z*(Dt-hit.time);
    CHECK(sim.ball.position.z<1.474 && sim.ball.velocity.z<0);
}
}

int main() {
    fastCrossing();
    brushAndSpin();
    movingBlade();
    perimeter();
    integration();
    std::printf("paddle: %d checks passed\n",checks);
}
