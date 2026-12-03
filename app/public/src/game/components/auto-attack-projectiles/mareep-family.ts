import type { GameObjects } from "phaser"
import Phaser from "phaser"

export function drawMareepFamilyProjectile(
  projectile: GameObjects.Graphics,
  container: GameObjects.Container,
  scene: Phaser.Scene
) {
  const getWoolShapePoints = (coordinates: [number, number][]) => {
    const [start, ...points] = coordinates
    return new Phaser.Curves.Path(start[0], start[1])
      .splineTo(points.map(([x, y]) => new Phaser.Math.Vector2(x, y)))
      .closePath()
      .getPoints(8)
  }
  const insetWoolShape = (
    points: Phaser.Math.Vector2[],
    scaleX: number,
    scaleY: number,
    centerX: number
  ) =>
    points.map(
      ({ x, y }) =>
        new Phaser.Math.Vector2(centerX + (x - centerX) * scaleX, y * scaleY)
    )

  const woolTail = scene.add.container(-13, 0)
  const tail = scene.add.graphics()
  const tailPoints = getWoolShapePoints([
    [2, -2.5],
    [0, -5],
    [-4, -6],
    [-8, -5],
    [-12, -5.5],
    [-17, -3],
    [-21, 0],
    [-17, 3],
    [-12, 5.5],
    [-8, 5],
    [-4, 6],
    [0, 5],
    [2, 2.5]
  ])
  tail.fillStyle(0x111111, 1)
  tail.fillPoints(tailPoints, true)
  tail.fillStyle(0xd9a951, 1)
  tail.fillPoints(insetWoolShape(tailPoints, 0.92, 0.76, -7), true)
  tail.fillStyle(0xffefd1, 1)
  tail.fillPoints(insetWoolShape(tailPoints, 0.84, 0.58, -7), true)
  woolTail.add(tail)
  container.add(woolTail)

  const woolBall = scene.add.container(-2, 0)
  const wool = scene.add.graphics()
  const woolPoints = getWoolShapePoints([
    [-13, 0],
    [-12, -4],
    [-9, -7],
    [-6, -8],
    [-4, -11],
    [0, -10],
    [2, -8],
    [5, -7],
    [7, -4],
    [7, 0],
    [5, 4],
    [2, 7],
    [-2, 8],
    [-6, 7],
    [-9, 5],
    [-12, 3]
  ])
  wool.fillStyle(0x111111, 1)
  wool.fillPoints(woolPoints, true)
  wool.fillStyle(0xd9a951, 1)
  wool.fillPoints(insetWoolShape(woolPoints, 0.92, 0.86, -3), true)
  wool.fillStyle(0xffefd1, 1)
  wool.fillPoints(insetWoolShape(woolPoints, 0.84, 0.72, -3), true)
  wool.fillStyle(0xffffff, 0.75)
  wool.fillCircle(-5, -5, 2)
  wool.fillCircle(0, -7, 1.5)
  woolBall.add(wool)

  const glow = scene.add.graphics().setPosition(7, 0).setAlpha(0.35)
  glow.fillStyle(0xffc948, 0.8)
  glow.fillCircle(0, 0, 10)
  woolBall.add(glow)

  const bulb = scene.add.graphics().setPosition(7, 0)
  bulb.fillStyle(0x111111, 1)
  bulb.fillCircle(0, 0, 8.5)
  bulb.fillStyle(0x9c5e1c, 0.95)
  bulb.fillCircle(0, 0, 7.5)
  bulb.fillStyle(0xffbd36, 1)
  bulb.fillCircle(0, 0, 6.5)
  bulb.fillStyle(0xffffff, 0.95)
  bulb.fillCircle(-2, -3, 1.8)
  woolBall.add(bulb)
  container.add(woolBall)

  const woolTween = scene.tweens.add({
    targets: woolBall,
    y: -1.5,
    rotation: -0.05,
    duration: 300,
    ease: "Sine.easeInOut",
    repeat: -1,
    yoyo: true,
    paused: true
  })
  const woolTailTween = scene.tweens.add({
    targets: woolTail,
    y: -1.2,
    rotation: -0.07,
    duration: 380,
    ease: "Sine.easeInOut",
    repeat: -1,
    yoyo: true,
    paused: true
  })
  const glowTween = scene.tweens.add({
    targets: glow,
    alpha: 0.6,
    scale: 1.2,
    duration: 330,
    ease: "Sine.easeInOut",
    repeat: -1,
    yoyo: true,
    paused: true
  })

  const animationTweens = [woolTween, woolTailTween, glowTween]
  const stopAnimation = () => animationTweens.forEach((tween) => tween.stop())
  container.once("launch", () =>
    animationTweens.forEach((tween) => tween.play())
  )
  container.once("impact", stopAnimation)
  container.once("destroy", stopAnimation)

  projectile.setVisible(false)
}
