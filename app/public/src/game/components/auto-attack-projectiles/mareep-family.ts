import type Phaser from "phaser"
import type { GameObjects } from "phaser"

export function drawMareepFamilyProjectile(
  projectile: GameObjects.Graphics,
  container: GameObjects.Container,
  scene: Phaser.Scene
) {
  const electricTail = scene.add.container(-13, 0)
  const tail = scene.add.graphics()
  const drawElectricArc = () => {
    tail.beginPath()
    tail.moveTo(11, 0)
    tail.lineTo(6, -2)
    tail.lineTo(3, 1)
    tail.lineTo(-2, -4)
    tail.lineTo(-7, 1)
    tail.lineTo(-12, -1)
    tail.lineTo(-18, 4)
    tail.strokePath()
  }
  tail.lineStyle(3.4, 0x9c5e1c, 0.9)
  drawElectricArc()
  tail.lineStyle(2.1, 0xffb833, 1)
  drawElectricArc()
  tail.lineStyle(0.9, 0xfff5c2, 0.95)
  drawElectricArc()

  tail.lineStyle(1.4, 0xffe27a, 0.95)
  tail.beginPath()
  tail.moveTo(2, -6)
  tail.lineTo(-2, -10)
  tail.lineTo(-1, -6)
  tail.strokePath()
  tail.beginPath()
  tail.moveTo(-8, 6)
  tail.lineTo(-13, 10)
  tail.lineTo(-11, 6)
  tail.strokePath()
  electricTail.add(tail)
  container.add(electricTail)

  const lightOrb = scene.add.container(-2, 0)

  const glow = scene.add.graphics().setPosition(7, 0).setAlpha(0.35)
  glow.fillStyle(0xffc948, 0.8)
  glow.fillCircle(0, 0, 10)
  lightOrb.add(glow)

  const bulb = scene.add.graphics().setPosition(7, 0)
  bulb.fillStyle(0x111111, 1)
  bulb.fillCircle(0, 0, 8.5)
  bulb.fillStyle(0xa64636, 0.95)
  bulb.fillCircle(0, 0, 7.5)
  bulb.fillStyle(0xffbd36, 1)
  bulb.fillCircle(0, 0, 6.5)
  bulb.fillStyle(0xffffff, 0.95)
  bulb.fillCircle(-2, -3, 1.8)
  lightOrb.add(bulb)
  container.add(lightOrb)

  const lightOrbTween = scene.tweens.add({
    targets: lightOrb,
    y: -1.5,
    rotation: -0.05,
    duration: 300,
    ease: "Sine.easeInOut",
    repeat: -1,
    yoyo: true,
    paused: true
  })
  const electricTailTween = scene.tweens.add({
    targets: electricTail,
    y: -0.8,
    rotation: -0.025,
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

  const animationTweens = [lightOrbTween, electricTailTween, glowTween]
  const stopAnimation = () => animationTweens.forEach((tween) => tween.stop())
  container.once("launch", () =>
    animationTweens.forEach((tween) => tween.play())
  )
  container.once("impact", stopAnimation)
  container.once("destroy", stopAnimation)

  projectile.setVisible(false)
}
