import type Phaser from "phaser"
import type { GameObjects } from "phaser"

export function drawMarillFamilyProjectile(
  projectile: GameObjects.Graphics,
  container: GameObjects.Container,
  scene: Phaser.Scene
) {
  projectile.fillStyle(0x35c9ee, 0.16)
  projectile.fillEllipse(-2, 0, 29, 13)

  projectile.lineStyle(1, 0x9af5ff, 0.85)
  projectile.strokeEllipse(-2, 0, 17, 15)

  projectile.fillStyle(0x087fb8, 0.82)
  projectile.fillEllipse(5, 0, 12, 11)
  projectile.fillStyle(0x39c8ed, 0.96)
  projectile.fillEllipse(5, 0, 9, 8.5)
  projectile.lineStyle(1.1, 0x111111, 1)
  projectile.strokeEllipse(5, 0, 12, 11)
  projectile.fillStyle(0xf1ffff, 0.95)
  projectile.fillEllipse(3, -2, 3.2, 2.4)

  const ripple = scene.add.graphics().setPosition(5, 0).setAlpha(0.15)
  ripple.lineStyle(1, 0xc8faff, 0.8)
  ripple.strokeEllipse(0, 0, 15, 13)
  container.addAt(ripple, 0)

  const bubbleTweens = [
    { x: -11, y: -4, targetX: -16, targetY: -7, delay: 0 },
    { x: -12, y: 4, targetX: -18, targetY: 7, delay: 130 }
  ].map(({ x, y, targetX, targetY, delay }) => {
    const bubble = scene.add.graphics().setPosition(x, y).setAlpha(0.5)
    bubble.fillStyle(0x39c8ed, 0.65)
    bubble.fillCircle(0, 0, 2.2)
    bubble.lineStyle(0.9, 0x111111, 1)
    bubble.strokeCircle(0, 0, 2.5)
    bubble.fillStyle(0xffffff, 0.95)
    bubble.fillCircle(-0.7, -0.8, 0.7)
    container.add(bubble)

    return scene.tweens.add({
      targets: bubble,
      x: targetX,
      y: targetY,
      alpha: 0.9,
      scale: 1.15,
      duration: 300,
      delay,
      ease: "Sine.easeInOut",
      repeat: -1,
      yoyo: true,
      paused: true
    })
  })

  const animationTweens = [
    scene.tweens.add({
      targets: projectile,
      scaleX: 1.08,
      scaleY: 0.94,
      duration: 320,
      ease: "Sine.easeInOut",
      repeat: -1,
      yoyo: true,
      paused: true
    }),
    scene.tweens.add({
      targets: ripple,
      scale: 1.35,
      alpha: 0.55,
      duration: 420,
      ease: "Sine.easeInOut",
      repeat: -1,
      yoyo: true,
      paused: true
    }),
    ...bubbleTweens
  ]
  const stopAnimation = () => animationTweens.forEach((tween) => tween.stop())
  container.once("launch", () =>
    animationTweens.forEach((tween) => tween.play())
  )
  container.once("impact", stopAnimation)
  container.once("destroy", stopAnimation)
}
