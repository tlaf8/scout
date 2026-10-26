# SCOUT - Search and Cold-weather Observation UAV Technology

## Introduction

This repository contains the software developed for SCOUT, a ruggedized Vertical Take-Off and Landing (VTOL) Unmanned Aerial Vehicle (UAV) designed to assist Search and Rescue (SAR) operations in harsh, cold-weather environments.

SCOUT uses thermal imaging alongside machine learning and computer vision to identify potential human heat signatures, helping SAR operators locate lost or injured individuals.

## About This Repository

The repository is organized into three main components:

1. **Camera Acquisition (`onboard/camera`):** Captures and processes images from the UAV's camera(s).
2. **Human Detection (`onboard/detection`):** Analyzes imagery to detect potential people and heat signatures.
3. **Ground Control Station (`gcs`):** Displays UAV telemetry, detection events, and video.

Supporting folders: `contracts/` (schemas for data exchanged between onboard software and the GCS), `sim/` (simulated UAV data for development), `docs/` (architecture and decision records), and `scratch/` (prototypes).

```
SCOUT/
├── onboard/
│   ├── camera/
│   └── detection/
├── gcs/
├── contracts/
├── sim/
├── scratch/
├── docs/
│   ├── architecture.md
│   ├── ENGINEERING_GUIDELINES.md
│   └── decisions/
└── README.md
```

See `docs/architecture.md` for the system boundaries and GCS design. MAVLink routing is handled by mavlink-router in a separate repository, and flight planning stays in Mission Planner / ArduPilot.

### Thermal Camera Interface

The UAV will use a 640 × 512 pixel thermal imaging sensor with a 9.1 mm lens and a 46.21° × 37.69° field of view (FOV).

The sensor provides a USB interface, allowing images to be captured and processed using Python and OpenCV. This component handles image acquisition and preprocessing for the detection algorithm.

### Thermal Human Detection

A machine learning and computer vision algorithm will analyze thermal imagery to detect potential human heat signatures.

The system will use existing detection models, with publicly available thermal imaging datasets used to evaluate performance and fine-tune models if necessary.

When a potential human is detected, the operator will be notified with a confidence score and relevant GPS coordinates, where available. This information will help operators evaluate detections and decide how to proceed.

### Ground Control Station

A custom Ground Control Station (GCS) will display real-time telemetry from the Pixhawk flight controller, alongside detection events and potentially a live thermal video feed.

The GCS will provide operators with a central interface to monitor the UAV and review potential human detections during SAR operations.

### Scratch Directory

An additional directory, `scratch/`, contains experimental scripts, development utilities, and other tools used throughout the project.

This directory has no enforced structure and serves as a space for testing and prototyping. However, code related to the three main components should be placed in their respective directories.
