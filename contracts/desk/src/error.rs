use soroban_sdk::contracterror;

/// Errors returned by the fund desk contract.
#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum DeskError {
    InvalidCalendar = 1,
    InvalidNav = 2,
    InvalidAmount = 3,
    AlreadyOpen = 4,
    ClosedDay = 5,
    NavAlreadyStruck = 6,
    NavNotStruck = 7,
    OrderNotFound = 8,
    AlreadySettled = 9,
    TooEarly = 10,
    NotAllowed = 11,
    InsufficientCash = 12,
    InsufficientShares = 13,
    Overflow = 14,
    BeforeEpoch = 15,
    DayNotOver = 16,
    BeforeCutoff = 17,
}
