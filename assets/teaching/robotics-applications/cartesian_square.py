"""Plan an XY square from the current tool pose of the Panda mock demo."""

import argparse
from copy import deepcopy
from math import isfinite
from threading import Thread

import rclpy
from controller_manager_msgs.srv import ListHardwareComponents
from moveit_msgs.msg import MoveItErrorCodes, RobotState
from moveit_msgs.srv import GetCartesianPath, GetPositionFK
from pymoveit2 import MoveIt2
from rclpy.executors import SingleThreadedExecutor
from rclpy.qos import qos_profile_sensor_data
from rclpy.wait_for_message import wait_for_message
from sensor_msgs.msg import JointState
from std_msgs.msg import Header


GROUP = "panda_arm"
BASE = "panda_link0"
TIP = "panda_link8"
JOINT_NAMES = [f"panda_joint{i}" for i in range(1, 8)]


def call_service(node, service, name, request):
    client = node.create_client(service, name)
    try:
        if not client.wait_for_service(timeout_sec=5.0):
            raise RuntimeError(f"{name} 不可用，请确认 Panda demo 正在运行。")
        future = client.call_async(request)
        rclpy.spin_until_future_complete(node, future, timeout_sec=10.0)
        if not future.done():
            future.cancel()
            raise RuntimeError(f"{name} 响应超时。")
        return future.result()
    finally:
        node.destroy_client(client)


def read_state(node):
    received, msg = wait_for_message(
        JointState, node, "/joint_states",
        qos_profile=qos_profile_sensor_data, time_to_wait=5.0,
    )
    if not received:
        raise RuntimeError("未收到 Panda 的 /joint_states。")
    joints = dict(zip(msg.name, msg.position))
    if any(name not in joints or not isfinite(joints[name]) for name in JOINT_NAMES):
        raise RuntimeError("/joint_states 缺少有效的 Panda 关节角。")
    return RobotState(
        is_diff=True,
        joint_state=JointState(name=list(joints), position=list(joints.values())),
    )


def plan_square(node, start_state, side, speed_scale):
    # 正运动学将当前关节角转换为末端在基座坐标系中的位姿。
    fk = call_service(node, GetPositionFK, "/compute_fk", GetPositionFK.Request(
        header=Header(frame_id=BASE), fk_link_names=[TIP], robot_state=start_state,
    ))
    if fk.error_code.val != MoveItErrorCodes.SUCCESS or len(fk.pose_stamped) != 1:
        raise RuntimeError("无法求得 Panda 当前的末端位姿。")
    start = fk.pose_stamped[0].pose

    # 从当前位置依次走 +X、+Y、-X、-Y，Z 与四元数沿用起点的值。
    waypoints = []
    for dx, dy in [(side, 0.0), (side, side), (0.0, side), (0.0, 0.0)]:
        pose = deepcopy(start)
        pose.position.x += dx
        pose.position.y += dy
        waypoints.append(pose)

    for index, pose in enumerate([start, *waypoints]):
        p = pose.position
        print(f"点 {index} = ({p.x:.4f}, {p.y:.4f}, {p.z:.4f}) m")

    # MoveIt 沿相邻途经点插补，求关节轨迹并安排时间。
    result = call_service(node, GetCartesianPath, "/compute_cartesian_path", GetCartesianPath.Request(
        header=Header(frame_id=BASE), start_state=start_state,
        group_name=GROUP, link_name=TIP, waypoints=waypoints,
        max_step=0.0025, avoid_collisions=True,
        max_velocity_scaling_factor=speed_scale,
        max_acceleration_scaling_factor=speed_scale,
    ))
    print(f"笛卡尔规划比例: {result.fraction:.2%}")
    if result.error_code.val != MoveItErrorCodes.SUCCESS or result.fraction < 1.0 - 1e-9:
        raise RuntimeError(f"方形路径未完整规划，MoveIt 状态码 {result.error_code.val}。")

    trajectory = result.solution.joint_trajectory
    times = [
        point.time_from_start.sec + point.time_from_start.nanosec * 1e-9
        for point in trajectory.points
    ]
    if len(times) < 2 or any(b <= a for a, b in zip(times, times[1:])):
        raise RuntimeError("返回的关节轨迹没有有效的时间序列。")
    print(f"轨迹点数: {len(times)}，计划时长: {times[-1]:.2f} s")
    return trajectory, times[-1]


def execute_mock(node, start_state, trajectory, duration):
    components = call_service(
        node, ListHardwareComponents, "/controller_manager/list_hardware_components",
        ListHardwareComponents.Request(),
    ).component
    plugins = [
        getattr(component, "plugin_name", "") or getattr(component, "class_type", "")
        for component in components
    ]
    if (not components or any(plugin != "mock_components/GenericSystem" for plugin in plugins)
            or not any(component.state.label == "active" for component in components)):
        raise RuntimeError("请在课件的 Panda mock demo 中执行这个示例。")

    original = dict(zip(start_state.joint_state.name, start_state.joint_state.position))
    latest_state = read_state(node).joint_state
    latest = dict(zip(latest_state.name, latest_state.position))
    if any(abs(latest[name] - original[name]) > 0.002 for name in JOINT_NAMES):
        raise RuntimeError("规划后 Panda 的起始姿态已改变，请重新规划。")

    moveit = MoveIt2(
        node=node, joint_names=JOINT_NAMES, group_name=GROUP,
        base_link_name=BASE, end_effector_name=TIP,
    )
    executor = SingleThreadedExecutor()
    executor.add_node(node)
    worker = Thread(target=executor.spin, daemon=True)
    worker.start()
    try:
        if not moveit.execute(trajectory) or not moveit.wait_until_executed(
            timeout_sec=duration + 10.0, cancel_on_timeout=True,
        ):
            raise RuntimeError("Panda mock 控制器未成功执行方形轨迹。")
        print("Panda mock 已执行完整方形轨迹。")
    finally:
        executor.shutdown()
        worker.join()
        moveit.destroy()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--side", type=float, default=0.20, help="方形边长，单位 m，默认 0.20")
    parser.add_argument(
        "--speed-scale", type=float, default=0.05,
        help="MoveIt 速度和加速度限制的缩放系数，范围 (0, 1]，默认 0.05",
    )
    parser.add_argument("--mock-execute", action="store_true", help="在 Panda mock demo 中执行")
    args = parser.parse_args()
    if not isfinite(args.side) or args.side <= 0:
        parser.error("--side 必须是正的有限数值。")
    if not 0 < args.speed_scale <= 1:
        parser.error("--speed-scale 必须大于 0 且不超过 1。")

    rclpy.init()
    node = rclpy.create_node("classroom_cartesian_square")
    try:
        start_state = read_state(node)
        trajectory, duration = plan_square(node, start_state, args.side, args.speed_scale)
        if args.mock_execute:
            execute_mock(node, start_state, trajectory, duration)
        else:
            print("只规划完成。")
    except RuntimeError as error:
        raise SystemExit(str(error)) from error
    finally:
        node.destroy_node()
        rclpy.try_shutdown()


if __name__ == "__main__":
    main()
