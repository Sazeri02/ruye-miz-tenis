# Use the same fingerprint at configure time and after the Emscripten link.
function(wasm_pair_digest base output)
  set(${output} "" PARENT_SCOPE)
  set(pair "")
  foreach(ext IN ITEMS mjs wasm)
    set(path "${base}.${ext}")
    if(NOT EXISTS "${path}")
      return()
    endif()
    file(SIZE "${path}" bytes)
    if(NOT bytes)
      return()
    endif()
    file(SHA256 "${path}" digest)
    string(APPEND pair "${digest}\n")
  endforeach()
  set(${output} "${pair}" PARENT_SCOPE)
endfunction()

function(configure_wasm_pair target directory)
  set(base "${directory}/${target}")
  set(record "${CMAKE_CURRENT_BINARY_DIR}/${target}.sha256")
  # Make tracks only the .mjs target. Invalidate that generated file if
  # either output changed, even if restored with a newer timestamp.
  wasm_pair_digest("${base}" actual)
  if(EXISTS "${record}")
    file(READ "${record}" expected)
  endif()
  if(NOT actual OR NOT actual STREQUAL expected)
    file(REMOVE "${base}.mjs")
  endif()
  set_target_properties(${target} PROPERTIES SUFFIX ".mjs"
    RUNTIME_OUTPUT_DIRECTORY "${directory}"
    ADDITIONAL_CLEAN_FILES "${base}.wasm;${record}")
  add_custom_command(TARGET ${target} POST_BUILD
    COMMAND "${CMAKE_COMMAND}" "-DBASE=${base}" "-DRECORD=${record}"
      -P "${CMAKE_CURRENT_FUNCTION_LIST_FILE}"
    VERBATIM)
endfunction()

# Only a successful link may create or update the record.
if(CMAKE_SCRIPT_MODE_FILE)
  wasm_pair_digest("${BASE}" actual)
  if(NOT actual)
    message(FATAL_ERROR "Missing or empty Emscripten output for ${BASE} after linking")
  endif()
  file(WRITE "${RECORD}" "${actual}")
endif()
