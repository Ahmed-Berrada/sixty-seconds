cmake_minimum_required(VERSION 3.25)
project(sixty_seconds LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

add_library(sixty STATIC engine/src/book.cpp engine/src/game.cpp engine/src/robots.cpp)
target_include_directories(sixty PUBLIC engine/include)
target_compile_options(sixty PRIVATE -Wall -Wextra -Wconversion -Wshadow -Werror -ffp-contract=off)

add_executable(sixty_fingerprint engine/tools/fingerprint.cpp)
target_link_libraries(sixty_fingerprint PRIVATE sixty)

if(EMSCRIPTEN)
  target_link_options(sixty_fingerprint PRIVATE -sEXIT_RUNTIME=1 -sALLOW_MEMORY_GROWTH=1)
  add_executable(engine wasm/bindings.cpp)
  target_link_libraries(engine PRIVATE sixty)
  target_link_options(engine PRIVATE
    -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=web,worker,node -sFILESYSTEM=0 -sALLOW_MEMORY_GROWTH=1
    -sEXPORTED_RUNTIME_METHODS=HEAP32 --no-entry)
  return()
endif()

option(SIXTY_BENCH "Build the benchmarks" OFF)
include(FetchContent)
FetchContent_Declare(googletest URL https://github.com/google/googletest/archive/refs/tags/v1.17.0.tar.gz)
FetchContent_MakeAvailable(googletest)
enable_testing()
include(GoogleTest)
add_executable(sixty_tests engine/tests/book_test.cpp engine/tests/game_test.cpp)
target_link_libraries(sixty_tests PRIVATE sixty GTest::gtest_main)
gtest_discover_tests(sixty_tests)

if(SIXTY_BENCH)
  set(BENCHMARK_ENABLE_TESTING OFF)
  FetchContent_Declare(benchmark URL https://github.com/google/benchmark/archive/refs/tags/v1.9.4.tar.gz)
  FetchContent_MakeAvailable(benchmark)
  add_executable(sixty_bench engine/bench/bench.cpp)
  target_link_libraries(sixty_bench PRIVATE sixty benchmark::benchmark)
endif()
