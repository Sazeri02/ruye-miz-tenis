#pragma once
#include "paddle/paddle.hpp"

namespace tt::paddle {

// Per integration interval. The engine owns surface geometry and event
// ordering. Feed this object only the last *accepted* surface contact,
// never a speculative sweep. The centre is the supported sphere centre.
class Support {
    Vec3 centre_{}, normal_{};
    int pinned_ = -1;
    static double dot(Vec3 a, Vec3 b) {
        return a.x*b.x+a.y*b.y+a.z*b.z;
    }
    // Numerical contact envelope, not a measured deformation.
    static constexpr double tolerance = 1e-6;
    bool opposed(const Contact& hit) const {
        return hit.hit && dot(normal_,hit.normal)<0 &&
               dot(normal_,hit.outgoing.position)-dot(normal_,centre_)<=tolerance;
    }
public:
    void observe(Vec3 centre, Vec3 normal) {
        centre_=centre;
        normal_=normal;
        pinned_=-1;
    }
    bool sustained(int player, const Contact& hit) const {
        return pinned_==player && opposed(hit);
    }
    // After applying a blade impulse, cancel only the component pressing
    // into an opposing support. Avoid repeatedly applying restitution to
    // the trapped ball when there is no space for a free-flight segment.
    bool settle(int player, const Contact& hit, BallState& ball) {
        const double vn = dot(normal_,ball.velocity);
        const double gap = dot(normal_,ball.position)-dot(normal_,centre_);
        if (!opposed(hit) || vn>=0) {
            *this={};
            return false;
        }
        pinned_=player;
        const auto project = [this](Vec3 v, double d) {
            return Vec3{v.x-normal_.x*d,v.y-normal_.y*d,v.z-normal_.z*d};
        };
        ball.position=project(ball.position,gap);
        ball.velocity=project(ball.velocity,vn);
        return true;
    }
};

} // namespace tt::paddle
