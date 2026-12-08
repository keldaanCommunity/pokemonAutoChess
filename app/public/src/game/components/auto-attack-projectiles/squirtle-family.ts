import type Phaser from "phaser"
import type { GameObjects } from "phaser"

export function drawSquirtleFamilyProjectile(
  projectile: GameObjects.Graphics,
  container: GameObjects.Container,
  scene: Phaser.Scene
) {
  const drawDroplet = (
    graphics: GameObjects.Graphics,
    x: number,
    y: number,
    width: number,
    height: number
  ) => {
    graphics.fillStyle(0x087fb8, 0.72)
    graphics.fillEllipse(x, y, width, height)
    graphics.fillStyle(0x39bde5, 0.92)
    graphics.fillEllipse(x, y + 0.25, width * 0.72, height * 0.68)
    graphics.lineStyle(1, 0x111111, 1)
    graphics.strokeEllipse(x, y, width, height)
    graphics.fillStyle(0xf1ffff, 0.95)
    graphics.fillEllipse(
      x - width * 0.2,
      y - height * 0.18,
      width * 0.28,
      height * 0.2
    )
  }

  projectile.fillStyle(0x38bde9, 0.14)
  projectile.fillEllipse(-3, 0, 23, 10)
  drawDroplet(projectile, 5, 0, 13.2, 10.2)

  const dropletTweens = [
    { x: -2, y: -2, width: 11.4, height: 8.8, delay: 0 },
    { x: -6, y: 3, width: 8.6, height: 6, delay: 60 },
    { x: -10, y: -4, width: 6, height: 4.6, delay: 120 },
    { x: -12, y: 4, width: 4.8, height: 3.8, delay: 180 }
  ].map(({ x, y, width, height, delay }) => {
    const droplet = scene.add.graphics().setPosition(x, y).setAlpha(0.75)
    drawDroplet(droplet, 0, 0, width, height)
    container.add(droplet)

    return scene.tweens.add({
      targets: droplet,
      x: x + 4,
      y: y - 1,
      alpha: 1,
      scale: 1.15,
      duration: 220,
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
      scaleX: 1.12,
      scaleY: 0.9,
      duration: 240,
      ease: "Sine.easeInOut",
      repeat: -1,
      yoyo: true,
      paused: true
    }),
    ...dropletTweens
  ]
  const stopAnimation = () => animationTweens.forEach((tween) => tween.stop())
  container.once("launch", () =>
    animationTweens.forEach((tween) => tween.play())
  )
  container.once("impact", stopAnimation)
  container.once("destroy", stopAnimation)
}
