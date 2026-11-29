// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ChakraProvider } from "@chakra-ui/react";
import type { InputHTMLAttributes, ReactNode } from "react";
import type { StorageLayout } from "@/lib/storage/model";
import { storageLookupPlan } from "@/lib/storage/lookup";
vi.mock("@/components/fnParams/inputs/AddressInput", () => ({
  AddressInput: ({
    labelAction,
    ...props
  }: InputHTMLAttributes<HTMLInputElement> & { labelAction: ReactNode }) => (
    <div>
      <input
        aria-label={props["aria-label"]}
        value={props.value}
        onChange={props.onChange}
      />
      {labelAction}
    </div>
  ),
}));
vi.mock("@/components/AddressBook/AddressBookButton", () => ({
  AddressBookButton: () => <button type="button">Address book</button>,
}));
import { StorageLookupForm } from "./StorageLookupForm";
afterEach(cleanup);
const layout: StorageLayout = {
  storage: [],
  types: {
    address: { label: "address", encoding: "inplace", numberOfBytes: "20" },
    uint: { label: "uint256", encoding: "inplace", numberOfBytes: "32" },
    string: { label: "string", encoding: "bytes", numberOfBytes: "32" },
    first: {
      label: "mapping(address => mapping(address => uint256))",
      encoding: "mapping",
      numberOfBytes: "32",
      key: "address",
      value: "second",
    },
    second: {
      label: "mapping(address => uint256)",
      encoding: "mapping",
      numberOfBytes: "32",
      key: "address",
      value: "uint",
    },
    array: {
      label: "mapping(address => uint256)[]",
      encoding: "dynamic_array",
      numberOfBytes: "32",
      base: "second",
    },
    mappingArray: {
      label: "mapping(address => uint256[])",
      encoding: "mapping",
      numberOfBytes: "32",
      key: "address",
      value: "array",
    },
    stringMap: {
      label: "mapping(string => uint256)",
      encoding: "mapping",
      numberOfBytes: "32",
      key: "string",
      value: "uint",
    },
  },
};
function mount(typeId: string) {
  const query = vi.fn();
  render(
    <ChakraProvider>
      <StorageLookupForm
        layout={layout}
        typeId={typeId}
        depth={0}
        chainId={1}
        loading={false}
        onQuery={query}
      />
    </ChakraProvider>
  );
  return query;
}
it("submits all consecutive mapping keys once, preserving order and address book controls", () => {
  const query = mount("first");
  const button = screen.getByRole("button", { name: "Query" });
  expect((button as HTMLButtonElement).disabled).toBe(true);
  const first = "0x1111111111111111111111111111111111111111";
  const second = "0x2222222222222222222222222222222222222222";
  fireEvent.change(screen.getByRole("textbox", { name: "Key 1 (address)" }), {
    target: { value: first },
  });
  expect((button as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByRole("textbox", { name: "Key 2 (address)" }), {
    target: { value: second },
  });
  expect(screen.getAllByRole("button", { name: "Address book" })).toHaveLength(
    2
  );
  fireEvent.click(button);
  expect(query).toHaveBeenCalledExactlyOnceWith(
    [
      { kind: "key", key: first },
      { kind: "key", key: second },
    ],
    false
  );
  expect(
    (
      screen.getByRole("textbox", {
        name: "Key 1 (address)",
      }) as HTMLInputElement
    ).value
  ).toBe(first);
  fireEvent.change(screen.getByRole("textbox", { name: "Key 2 (address)" }), {
    target: { value: first },
  });
  fireEvent.click(button);
  expect(query).toHaveBeenLastCalledWith(
    [
      { kind: "key", key: first },
      { kind: "key", key: first },
    ],
    false
  );
});
it("uses Continue when the result requires an array or mapping step", () => {
  const query = mount("array");
  fireEvent.change(screen.getByRole("textbox", { name: "Array index" }), {
    target: { value: "3" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(query).toHaveBeenCalledWith([{ kind: "index", index: "3" }], true);
  expect(storageLookupPlan(layout, "mappingArray").continues).toBe(true);
  expect(storageLookupPlan(layout, "first").continues).toBe(false);
});
it("allows an empty string mapping key", () => {
  const query = mount("stringMap");
  fireEvent.click(screen.getByRole("button", { name: "Query" }));
  expect(query).toHaveBeenCalledWith([{ kind: "key", key: "" }], false);
});
