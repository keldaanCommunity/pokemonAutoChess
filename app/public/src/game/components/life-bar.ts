import Phaser, { GameObjects } from "phaser"
import type { Team } from "../../../../types/enum/Game"
import { max } from "../../../../utils/number"
import { DEPTH } from "../depths"

/**
 * HP and PP bar of a pokemon. It is not a child of the pokemon's container: it lives in its own
 * layer (DEPTH.POKEMON_HP_BAR) so that no pokemon sprite, however tall, covers it, and follows its
 * owner instead.
 */
export default class LifeBar extends GameObjects.Graphics {
  maxHp: number = 1
  hp: number = 1
  shield: number = 0
  pp?: number = 0
  maxPP?: number = 100
  team: Team
  flip: boolean
  showHP: boolean
  showPP: boolean

  constructor({
    scene,
    owner,
    x,
    y,
    maxHP,
    hp,
    shield,
    maxPP,
    pp,
    team,
    flip,
    showHP = true,
    showPP = true
  }: {
    scene: Phaser.Scene
    owner: GameObjects.Container
    /** Offset from the owner, in the owner's local space */
    x: number
    y: number
    maxHP: number
    hp: number
    shield: number
    maxPP?: number
    pp?: number
    team: Team
    flip: boolean
    showHP: boolean
    showPP: boolean
  }) {
    super(scene, { x, y })
    this.maxHp = maxHP
    this.hp = hp
    this.shield = shield
    this.maxPP = maxPP
    this.pp = pp
    this.team = team
    this.flip = flip
    this.showHP = showHP
    this.showPP = showPP
    this.setDepth(DEPTH.POKEMON_HP_BAR)
    this.follow(owner, x, y)
  }

  /**
   * Copies the owner's position, scale, alpha and visibility before each render (also while the
   * scene is paused), and is destroyed with the owner.
   */
  private follow(
    owner: GameObjects.Container,
    offsetX: number,
    offsetY: number
  ) {
    const scene = this.scene
    const sync = () => {
      this.setPosition(
        owner.x + offsetX * owner.scaleX,
        owner.y + offsetY * owner.scaleY
      )
        .setScale(owner.scaleX, owner.scaleY)
        .setAlpha(owner.alpha)
        .setVisible(owner.visible)
    }
    const destroyWithOwner = () => this.destroy()
    sync()
    scene.add.existing(this)
    scene.events.on(Phaser.Scenes.Events.PRE_RENDER, sync)
    owner.once(Phaser.GameObjects.Events.DESTROY, destroyWithOwner)
    this.once(Phaser.GameObjects.Events.DESTROY, () => {
      scene.events.off(Phaser.Scenes.Events.PRE_RENDER, sync)
      owner.off(Phaser.GameObjects.Events.DESTROY, destroyWithOwner)
    })
  }

  draw() {
    const barWidth = 70
    const innerBarWidth = barWidth - 2
    const lifeBarBgColor = 0x303030
    const ppBarBgColor = 0x282828
    const allyLifeColor = 0x76c442
    const enemyLifeColor = 0xe76e55
    const shieldColor = 0xe0e0e0
    const ppColor = 0x209cee
    const hpPerSegment = 25

    this.clear()
    this.clearMask()

    this.translateCanvas(-barWidth / 2, 0)

    // hp and shield amount
    if (this.showHP) {
      const totalLife = Math.max(this.maxHp, this.hp + this.shield) // if hp + shield exceeds maxHP, the amount of segments should expand accordingly
      const lifePercentage = this.hp / totalLife
      const shieldPercentage = this.shield / totalLife

      this.save()

      this.fillStyle(0x000000)
      this.fillRoundedRect(0, 0, barWidth, 8, 2)

      this.translateCanvas(1, 1)
      this.fillStyle(lifeBarBgColor, 1)
      this.fillRect(0, 0, innerBarWidth, 6)

      const color =
        this.team === (this.flip ? 1 : 0) ? allyLifeColor : enemyLifeColor
      this.fillStyle(color, 1)
      this.fillRect(0, 0, lifePercentage * innerBarWidth, 6)
      if (this.shield > 0) {
        this.fillStyle(shieldColor)
        this.fillRect(
          lifePercentage * innerBarWidth,
          0,
          shieldPercentage * 68,
          6
        )
      }

      // hp segmentation
      const segmentSize = (hpPerSegment / totalLife) * innerBarWidth
      const numberOfSegments = ((totalLife - 0.1) / hpPerSegment) >> 0 // -0.1 to remove final segment on perfect intervals
      this.lineStyle(1, lifeBarBgColor)
      this.beginPath()
      for (let i = 1; i <= numberOfSegments; i++) {
        this.moveTo(i * segmentSize, 0)
        this.lineTo(i * segmentSize, 4)
      }
      this.closePath()
      this.strokePath()

      this.restore()
    }

    // PP
    if (
      this.showPP &&
      this.pp !== undefined &&
      this.maxPP !== undefined &&
      this.maxPP > 0
    ) {
      const ppPercentage = max(1)(this.pp / this.maxPP)

      this.fillStyle(0x000000)
      this.fillRoundedRect(0, 8, barWidth, 6, 2)

      this.fillStyle(ppBarBgColor, 1)
      this.fillRect(1, 9, innerBarWidth, 3)

      this.fillStyle(ppColor)
      this.fillRect(1, 9, ppPercentage * innerBarWidth, 3)
    }
  }

  setHp(value: number) {
    this.scene.tweens.add({
      targets: this,
      hp: value,
      duration: 150,
      onUpdate: this.draw.bind(this),
      ease: "Sine.easeOut"
    })
  }

  setShield(value: number) {
    this.scene.tweens.add({
      targets: this,
      shield: value,
      duration: 150,
      onUpdate: this.draw.bind(this),
      ease: "Sine.easeOut"
    })
  }

  setMaxHp(value: number) {
    this.maxHp = value
  }

  setPP(value: number) {
    this.scene.tweens.add({
      targets: this,
      pp: value,
      duration: 150,
      onUpdate: this.draw.bind(this),
      ease: "Sine.easeOut"
    })
  }

  setMaxPP(value: number) {
    this.maxPP = value
    if (this.pp === undefined) this.pp = 0
  }

  setTeam(team: number, flip: boolean) {
    this.team = team
    this.flip = flip
  }
}
