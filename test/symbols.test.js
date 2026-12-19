import { test } from 'node:test'
import assert from 'node:assert/strict'
import { battalions, companies, design } from '../engine/forces.js'
import {
  divisionSymbol,
  stackSymbols,
  symbolSVG,
  outlines,
  affiliation,
  flag,
} from '../public/symbols.js'

test('兵牌按作战营多数确定，装甲合并计数，同票与顺序无关，支援连不计入', () => {
  assert.equal(divisionSymbol({}), null)
  assert.equal(divisionSymbol({ T: 1, I: 2, G: 5 }), 'I')
  assert.equal(divisionSymbol({ I: 1, T: 1, Z: 1 }), 'T')
  assert.equal(divisionSymbol({ T: 2, I: 2 }), 'T')
  assert.equal(divisionSymbol({ I: 2, Z: 1, T: 1 }), 'T')
  assert.equal(divisionSymbol({ A: 2, I: 1 }), 'A')
  assert.equal('type' in design({ A: 2, I: 1 }), false)
  for (const code of Object.keys(battalions))
    assert.equal(divisionSymbol({ [code]: 1 }), code === 'Z' ? 'T' : code)
})
test('不同编制同省驻扎时按师数汇总，独立于部队排列', () => {
  const keys = [{ A: 10 }, { I: 1 }, { I: 2, A: 1 }]
  assert.deepEqual(stackSymbols(keys), { code: 'I', summary: '炮兵 × 1、步兵 × 2' })
  assert.deepEqual(stackSymbols(keys), stackSymbols([...keys].reverse()))
})
test('所有营连都有军标，各阵营共用矩形军标和所属国旗，只有描边区分关系', () => {
  for (const code of Object.keys({ ...battalions, ...companies })) {
    const svg = symbolSVG(code, code in companies ? 'company' : 'battalion')
    assert.doesNotMatch(svg, /d=""|undefined|未编入/)
  }
  const identities = [
    affiliation(true, false, false),
    affiliation(false, true, false),
    affiliation(false, false, true),
    affiliation(false, false, false),
  ]
  assert.equal(new Set(identities.map((i) => outlines[i])).size, 4)
  const shapes = identities.map((identity) => {
    const svg = symbolSVG('I', 'division', identity, 0)
    assert.ok(svg.includes('data-flag="0"'))
    assert.ok(svg.includes('stroke="' + outlines[identity] + '"'))
    return svg.slice(svg.indexOf('<rect')).replace(outlines[identity], '')
  })
  assert.equal(new Set(shapes).size, 1)
  assert.notEqual(flag(0), flag(1))
})
