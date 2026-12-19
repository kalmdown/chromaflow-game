import { useCallback, useEffect, useMemo, useState } from 'react'
import { TitleScreen } from './components/TitleScreen.tsx'
import { LevelSelect } from './components/LevelSelect.tsx'
import { GameScreen } from './components/GameScreen.tsx'
import type { WinPayload } from './components/GameScreen.tsx'
import { HowToPlay } from './components/HowToPlay.tsx'
import { Modal } from './components/Modal.tsx'
import { SaveTransfer } from './components/SaveTransfer.tsx'
import { UpdatePrompt } from './components/UpdatePrompt.tsx'
import { SettingsPanel } from './components/SettingsPanel.tsx'
import {
  ALL_LEVELS,
  CAMPAIGN_LEVELS,
  findLevel,
  levelNumber,
  nextLevelId,
  trackOf,
  visibleTracks,
} from './game/catalogue.ts'
import type { TrackId } from './game/catalogue.ts'
import {
  clearSave,
  emptySave,
  highestUnlocked,
  loadSave,
  recordWin,
  requestPersistentStorage,
  saveSave,
} from './game/progress.ts'
import type { SaveData, Settings } from './game/progress.ts'
import { useReducedMotion } from './hooks/useReducedMotion.ts'
import { useUpdater } from './hooks/useUpdater.ts'

type Screen = 'title' | 'levels' | 'play'

export default function App() {
  const [save, setSave] = useState<SaveData>(() => loadSave())
  const [screen, setScreen] = useState<Screen>('title')
  const [levelId, setLevelId] = useState<number>(() => 1)
  const [howToOpen, setHowToOpen] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [transferOpen, setTransferOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [trackId, setTrackId] = useState<TrackId>(() => trackOf(save.lastLevel).id)

  const reducedMotion = useReducedMotion(save.settings.motion)
  const updater = useUpdater()

  // Persist on every change; the save blob is tiny so this stays cheap.
  useEffect(() => saveSave(save), [save])

  // Ask once per load that the browser keep the save through storage pressure.
  useEffect(() => requestPersistentStorage(), [])

  useEffect(() => {
    document.documentElement.dataset.motion = reducedMotion ? 'reduced' : 'full'
  }, [reducedMotion])

  const level = findLevel(levelId) ?? ALL_LEVELS[0]
  const clearedCount = CAMPAIGN_LEVELS.filter((l) => save.records[String(l.id)]).length
  const totalStars = useMemo(
    () => CAMPAIGN_LEVELS.reduce((sum, l) => sum + (save.records[String(l.id)]?.stars ?? 0), 0),
    [save.records],
  )

  const startLevel = useCallback((id: number) => {
    setLevelId(id)
    setTrackId(trackOf(id).id)
    setScreen('play')
    // Lab levels are a preview, so Continue keeps pointing at the real tracks.
    const preview = trackOf(id).preview === true
    setSave((current) => ({ ...current, lastLevel: preview ? current.lastLevel : id, seenHowTo: true }))
  }, [])

  const handleWin = useCallback((payload: WinPayload) => {
    setSave((current) =>
      recordWin(current, payload.levelId, {
        stars: payload.stars,
        score: payload.score,
        turnsLeft: payload.turnsLeft,
        flawless: payload.flawless,
      }),
    )
  }, [])

  const handleSettings = useCallback((settings: Settings) => {
    setSave((current) => ({ ...current, settings }))
  }, [])

  // Continue resumes in the track the player last played.
  const resumeTrack = trackOf(save.lastLevel)
  const resume = highestUnlocked(save, resumeTrack.levels.length, resumeTrack.firstId)
  const resumeLabel =
    resumeTrack.id === 'classic' ? `Level ${levelNumber(resume)}` : `${resumeTrack.name} ${levelNumber(resume)}`
  const nextId = nextLevelId(levelId)

  return (
    <div className="app">
      {screen === 'title' && (
        <TitleScreen
          clearedCount={clearedCount}
          totalLevels={CAMPAIGN_LEVELS.length}
          totalStars={totalStars}
          hasProgress={clearedCount > 0}
          continueLabel={clearedCount > 0 ? `Continue · ${resumeLabel}` : 'Play'}
          reducedMotion={reducedMotion}
          onPlay={() => startLevel(save.seenHowTo ? resume : 1)}
          onLevels={() => setScreen('levels')}
          onHowToPlay={() => setHowToOpen(true)}
          onSettings={() => setSettingsOpen(true)}
          onTransferSave={() => setTransferOpen(true)}
          onResetProgress={() => setConfirmReset(true)}
          onCheckForUpdate={updater.checkNow}
        />
      )}

      {screen === 'levels' && (
        <LevelSelect
          save={save}
          tracks={visibleTracks(save.settings.unlockAll)}
          trackId={trackId}
          onTrackChange={setTrackId}
          onPlay={startLevel}
          onBack={() => setScreen('title')}
        />
      )}

      {screen === 'play' && (
        <GameScreen
          key={level.id}
          level={level}
          settings={save.settings}
          reducedMotion={reducedMotion}
          record={save.records[String(level.id)]}
          hasNext={nextId !== undefined}
          onWin={handleWin}
          onNext={() => nextId !== undefined && startLevel(nextId)}
          onExit={() => setScreen('levels')}
          onSettingsChange={handleSettings}
        />
      )}

      {howToOpen && <HowToPlay onClose={() => setHowToOpen(false)} />}

      {settingsOpen && (
        <Modal
          title="Settings"
          onClose={() => setSettingsOpen(false)}
          footer={
            <button type="button" className="button" onClick={() => setSettingsOpen(false)}>
              Done
            </button>
          }
        >
          <SettingsPanel settings={save.settings} onChange={handleSettings} />
        </Modal>
      )}

      {transferOpen && (
        <Modal
          title="Back up / transfer"
          onClose={() => setTransferOpen(false)}
          footer={
            <button type="button" className="button" onClick={() => setTransferOpen(false)}>
              Done
            </button>
          }
        >
          <SaveTransfer save={save} onImport={setSave} />
        </Modal>
      )}

      <UpdatePrompt updater={updater} />

      {confirmReset && (
        <Modal
          title="Reset all progress?"
          onClose={() => setConfirmReset(false)}
          footer={
            <>
              <button type="button" className="button" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="button button--danger"
                onClick={() => {
                  clearSave()
                  setSave(emptySave())
                  setConfirmReset(false)
                }}
              >
                Erase everything
              </button>
            </>
          }
        >
          <p>
            Every cleared level, star and best score will be deleted from this browser. Settings
            return to their defaults. This cannot be undone.
          </p>
        </Modal>
      )}
    </div>
  )
}
