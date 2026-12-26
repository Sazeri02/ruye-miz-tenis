#include "paddle/paddle.hpp"
#include <algorithm>
#include <cmath>
#include <cstdio>

namespace {
using namespace tt;
Vec3 operator+(Vec3 a, Vec3 b) { return {a.x+b.x,a.y+b.y,a.z+b.z}; }
Vec3 operator-(Vec3 a, Vec3 b) { return {a.x-b.x,a.y-b.y,a.z-b.z}; }
Vec3 operator*(Vec3 a, double k) { return {a.x*k,a.y*k,a.z*k}; }
double length(Vec3 a) { return std::sqrt(a.x*a.x+a.y*a.y+a.z*a.z); }
Vec3 unit(Vec3 a) { return a*(1/length(a)); }
Quat multiply(Quat a, Quat b) {
    return {a.w*b.x+a.x*b.w+a.y*b.z-a.z*b.y,
            a.w*b.y-a.x*b.z+a.y*b.w+a.z*b.x,
            a.w*b.z+a.x*b.y-a.y*b.x+a.z*b.w,
            a.w*b.w-a.x*b.x-a.y*b.y-a.z*b.z};
}
Quat turn(Vec3 axis, double radians) {
    const Vec3 v = unit(axis)*std::sin(.5*radians);
    return {v.x,v.y,v.z,std::cos(.5*radians)};
}
Vec3 rotate(Quat q, Vec3 a) {
    const Quat v = multiply(multiply(q,{a.x,a.y,a.z,0}),{-q.x,-q.y,-q.z,q.w});
    return {v.x,v.y,v.z};
}
}

int main() {
    // Construct the exact contact on a rotated elliptical corner, then
    // trace both objects backwards and forwards from that common event.
    int misses = 0;
    double timeError = 0, normalError = 0;
    constexpr int count = 8192;
    paddle::Equipment equipment;
    // This analytic oracle describes an isolated ellipse, including its
    // lower arc where an attached grip would intercept the ball first.
    equipment.includeHandle = false;
    for (int i=0; i<count; ++i) {
        const double t = (1+i%128)*Dt/128;
        const double phi = i*.63, tilt = (i%91)*.017453292519943295;
        const double c = std::cos(phi), s = std::sin(phi);
        const double side = i%2 ? -1 : 1, speed = 18+i%55;
        const double a = equipment.halfWidth, h = equipment.halfHeight;
        const Quat q = turn({s,-c,.3},i*.47);
        const Vec3 axis{c,s,-.7};
        const double omega = 7+i%39;
        const Vec3 radial = unit({c/a,s/h,0});
        const Vec3 normal = rotate(q,radial*std::sin(tilt)+Vec3{0,0,side*std::cos(tilt)});
        const Vec3 point = rotate(q,{a*c,h*s,side*equipment.halfDepth});
        const Vec3 center{.4,1.2,1.56};
        const Vec3 drive{-3,4,1};
        PlayerState start,end;
        start.paddle = center-drive*t;
        end.paddle = center+drive*(Dt-t);
        start.rotation = multiply(turn(axis,-omega*t),q);
        end.rotation = multiply(turn(axis,omega*(Dt-t)),q);
        const Vec3 v = drive-normal*speed;
        const BallState ball{center+point+normal*.02-v*t,v};
        const auto hit = paddle::sweep(ball,start,end,Dt,equipment);
        if (!hit.hit) { std::printf("miss i %d t %.12g tilt %.9f\n",i,t,tilt); ++misses; continue; }
        timeError = std::max(timeError,std::abs(hit.time-t));
        normalError = std::max(normalError,length(hit.normal-normal));
    }
    std::printf("3D rim: %d/%d misses, max time %.3g s, max normal error %.3g\n",
                misses,count,timeError,normalError);
    return misses || timeError>5e-11 || normalError>1e-7;
}
