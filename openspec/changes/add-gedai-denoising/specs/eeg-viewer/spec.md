## ADDED Requirements
### Requirement: EEG Viewer Mode
The EEG viewer SHALL offer a viewer mode in which the traces and their controls fill the browser window, covering the rest of the analysis page. It SHALL be opened from the viewer card and by the `view=eeg` query parameter, and closed by an Exit control or the Escape key, returning to the analysis page with the viewer's position and settings kept. The trace area SHALL use all the height left by the controls.

#### Scenario: Open and close
- **WHEN** the analyst selects "EEG Viewer mode" on the viewer card
- **THEN** the viewer fills the window and the page behind does not scroll
- **WHEN** the analyst presses Escape
- **THEN** the analysis page is shown again with the same window position, sensitivity and channels

#### Scenario: Opened by link
- **WHEN** the analysis page is opened with `?view=eeg`
- **THEN** the viewer opens in viewer mode

### Requirement: Viewer Mode Views
Viewer mode SHALL offer four views of the traces: overlay (denoised over the original), denoised, noise (the original, prepared with the analysis filters and reference, minus the denoised signal) and original. The views that need the denoised recording SHALL be disabled until the recording has been analysed.

#### Scenario: Noise view
- **GIVEN** an analysed recording
- **WHEN** the analyst selects the noise view
- **THEN** each trace shows what the analysis removed from that channel

#### Scenario: Not yet analysed
- **GIVEN** a recording with no completed analysis
- **WHEN** viewer mode is opened
- **THEN** the original view is shown and the other three are disabled

### Requirement: Viewer Mode Navigation
Viewer mode SHALL support keyboard and mouse navigation without focusing the traces first: number keys for the views, arrow keys and Page Up/Down/Home/End for time, up/down arrows and the mouse wheel for trace height, plus/minus and Ctrl + wheel for window length, and bracket keys to jump to the previous or next rejected epoch. Keys typed into a form field SHALL NOT trigger shortcuts. It SHALL show an overview strip of the whole recording, marking the current window and the rejected epochs, and, when GEDAI ran, the fraction of signal removed over time; selecting a point on the strip SHALL move the window there.

#### Scenario: Jump to a rejected epoch
- **GIVEN** an analysis with rejected epochs
- **WHEN** the analyst presses `]`
- **THEN** the window moves to the next rejected epoch after the current position

#### Scenario: Typing in a field
- **WHEN** the analyst types `3` into the sensitivity box
- **THEN** the view does not change

#### Scenario: Seek from the overview strip
- **WHEN** the analyst clicks a point on the overview strip
- **THEN** the window is centred on that time
