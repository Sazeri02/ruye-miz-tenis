cmake_minimum_required(VERSION 3.20)
project(ruye LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
file(GLOB DEPARTMENTS CONFIGURE_DEPENDS native/*/src/*.cpp)
add_executable(studio native/contracts/bridge.cpp ${DEPARTMENTS})
file(GLOB ENGINE CONFIGURE_DEPENDS native/engine/src/*.cpp)
if(NOT ENGINE)
  target_sources(studio PRIVATE native/contracts/calibration.cpp)
  message(STATUS "Using the static calibration fixture until engine sources are present")
endif()
target_include_directories(studio PRIVATE native)
target_compile_options(studio PRIVATE -ffp-contract=off)
if(EMSCRIPTEN)
  set(WASM_DIR "${CMAKE_SOURCE_DIR}/public/wasm")
  # Emscripten emits two files, but Make tracks only the .mjs executable.
  # Reconfigure via npm run wasm to relink a missing or empty companion.
  set(WASM_RELINK "${CMAKE_CURRENT_BINARY_DIR}/studio.relink")
  if(EXISTS "${WASM_DIR}/studio.wasm")
    file(SIZE "${WASM_DIR}/studio.wasm" WASM_BYTES)
  endif()
  if(NOT WASM_BYTES OR NOT EXISTS "${WASM_RELINK}")
    file(TOUCH "${WASM_RELINK}")
  endif()
  set_target_properties(studio PROPERTIES SUFFIX ".mjs"
    RUNTIME_OUTPUT_DIRECTORY "${WASM_DIR}" LINK_DEPENDS "${WASM_RELINK}"
    ADDITIONAL_CLEAN_FILES "${WASM_DIR}/studio.wasm")
  target_link_options(studio PRIVATE --no-entry -sMODULARIZE=1 -sEXPORT_ES6=1
    "-sEXPORTED_FUNCTIONS=['_tt_hz','_tt_reset','_tt_step']"
    "-sEXPORTED_RUNTIME_METHODS=['HEAPF64']")
endif()
